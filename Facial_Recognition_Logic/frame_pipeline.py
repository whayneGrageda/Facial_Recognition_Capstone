"""Lock-free shared-memory latest-frame transport for camera frames.

A small header stores (sequence, height, width, channels). The writer clears
the sequence, writes pixels, then publishes a new sequence number. The reader
copies a frame and verifies the sequence did not change mid-copy; torn frames
are discarded and retried on the next poll.
"""

import struct
from multiprocessing import shared_memory

import numpy as np

HEADER_BYTES = 32
HEADER_FORMAT = '<qqqq'


class SharedFrameWriter:
    def __init__(self, width: int, height: int):
        self.width = int(width)
        self.height = int(height)
        self.capacity = self.width * self.height * 3
        self.size = HEADER_BYTES + self.capacity
        self.shm = shared_memory.SharedMemory(create=True, size=self.size)
        self.name = self.shm.name
        self._view = np.frombuffer(self.shm.buf, dtype=np.uint8)
        self._seq = 0
        struct.pack_into(HEADER_FORMAT, self._view, 0, 0, self.height, self.width, 3)

    def write(self, frame: np.ndarray) -> bool:
        if frame is None:
            return False
        h, w = frame.shape[:2]
        channels = frame.shape[2] if frame.ndim == 3 else 1
        nbytes = h * w * channels
        if nbytes > self.capacity or channels != 3:
            return False
        contiguous = np.ascontiguousarray(frame)
        # Mark as writing before touching pixels.
        struct.pack_into(HEADER_FORMAT, self._view, 0, 0, h, w, channels)
        self._view[HEADER_BYTES:HEADER_BYTES + nbytes] = contiguous.reshape(-1)
        self._seq += 1
        struct.pack_into(HEADER_FORMAT, self._view, 0, self._seq, h, w, channels)
        return True

    def close(self, unlink: bool = True):
        try:
            self._view = None
        except Exception:
            pass
        try:
            self.shm.close()
        except Exception:
            pass
        if unlink:
            try:
                self.shm.unlink()
            except Exception:
                pass


class SharedFrameReader:
    def __init__(self, name: str):
        self.shm = shared_memory.SharedMemory(name=name)
        self._view = np.frombuffer(self.shm.buf, dtype=np.uint8)
        self._last_seq = 0
        self.capacity = len(self.shm.buf) - HEADER_BYTES

    def read_latest(self):
        try:
            seq, h, w, channels = struct.unpack_from(HEADER_FORMAT, self._view, 0)
            if seq == 0 or seq == self._last_seq:
                return None
            if channels != 3 or h <= 0 or w <= 0:
                return None
            nbytes = h * w * channels
            if nbytes > self.capacity:
                return None
            frame = self._view[HEADER_BYTES:HEADER_BYTES + nbytes].reshape(h, w, channels).copy()
            seq_after = struct.unpack_from(HEADER_FORMAT, self._view, 0)[0]
            if seq_after != seq:
                return None
            self._last_seq = seq
            return frame
        except Exception:
            return None

    def close(self):
        try:
            self._view = None
        except Exception:
            pass
        try:
            self.shm.close()
        except Exception:
            pass

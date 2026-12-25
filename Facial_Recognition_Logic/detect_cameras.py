"""
Quick camera detection script to find available camera indices
"""
import cv2

print("Detecting available cameras...")
print("=" * 50)

available = []
for i in range(10):  # Check indices 0-9
    try:
        cap = cv2.VideoCapture(i, cv2.CAP_DSHOW)  # Windows DirectShow
        if cap.isOpened():
            ret, frame = cap.read()
            if ret and frame is not None:
                available.append(i)
                # Get camera properties
                width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
                height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
                print(f"✓ Camera {i}: AVAILABLE ({width}x{height})")
            cap.release()
        else:
            print(f"✗ Camera {i}: Not available")
    except Exception as e:
        print(f"✗ Camera {i}: Error - {e}")

print("=" * 50)
print(f"\nFound {len(available)} camera(s): {available}")

if len(available) >= 2:
    print(f"\nSuggested configuration:")
    print(f"TIMEIN_CAMERA_INDEX={available[0]}")
    print(f"TIMEOUT_CAMERA_INDEX={available[1]}")
elif len(available) == 1:
    print(f"\nWARNING: Only 1 camera detected!")
    print(f"TIMEIN_CAMERA_INDEX={available[0]}")
    print(f"TIMEOUT_CAMERA_INDEX={available[0]}")
else:
    print("\nERROR: No cameras detected!")

input("\nPress Enter to exit...")

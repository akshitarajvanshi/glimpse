"""Download official OpenCV Zoo weights, verifying their published LFS hashes."""
import hashlib
import os
from pathlib import Path
import urllib.request

DESTINATION = Path(os.getenv("FACE_MODEL_DIR", str(Path(__file__).resolve().parents[1] / "models")))
MODELS = {
    "face_detection_yunet/face_detection_yunet_2023mar.onnx": "8f2383e4dd3cfbb4553ea8718107fc0423210dc964f9f4280604804ed2552fa4",
    "face_recognition_sface/face_recognition_sface_2021dec.onnx": "0ba9fbfa01b5270c96627c4ef784da859931e02f04419c829e83484087c34e79",
}


def main():
    DESTINATION.mkdir(parents=True, exist_ok=True)
    for model, checksum in MODELS.items():
        target = DESTINATION / Path(model).name
        if target.exists() and hashlib.sha256(target.read_bytes()).hexdigest() == checksum:
            print(f"Verified {target.name}")
            continue
        temporary = target.with_suffix(".download")
        try:
            url = "https://media.githubusercontent.com/media/opencv/opencv_zoo/main/models/" + model
            with urllib.request.urlopen(url, timeout=120) as response, temporary.open("wb") as output:
                while chunk := response.read(1024 * 1024):
                    output.write(chunk)
            if hashlib.sha256(temporary.read_bytes()).hexdigest() != checksum:
                raise RuntimeError(f"Checksum mismatch: {target.name}")
            temporary.replace(target)
            print(f"Installed {target.name}")
        finally:
            temporary.unlink(missing_ok=True)


if __name__ == "__main__":
    main()

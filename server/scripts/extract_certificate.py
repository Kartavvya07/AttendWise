import base64
from contextlib import redirect_stdout
import json
import re
import sys


def metadata_from_text(text):
    lines = [re.sub(r"\s+", " ", line).strip(" :\t") for line in text.splitlines()]
    lines = [line for line in lines if line]
    joined = "\n".join(lines)

    recipient = ""
    for pattern in (r"(?:awarded|presented|issued|granted)\s+to\s+([A-Z][A-Za-z .'-]{2,80})", r"certify\s+that\s+([A-Z][A-Za-z .'-]{2,80})"):
        match = re.search(pattern, joined, re.I)
        if match:
            recipient = match.group(1).strip(" .,;:")
            break

    organizer = ""
    for line in lines:
        match = re.match(r"(?:organized|provided|issued|hosted|sponsored)\s+by\s*[:,-]?\s*(.+)", line, re.I)
        if match:
            organizer = match.group(1).strip(" .,;:")
            break

    event = ""
    for line in lines[:18]:
        lowered = line.lower()
        if len(line) > 8 and len(line) < 150 and not re.search(r"\d{4}|certificate|certify|awarded|presented|participat|completion", lowered):
            if line != recipient and not re.match(r"^(this is|has successfully|for .{1,30} participation)", lowered):
                event = line
                break

    points = re.search(r"\bactivity points?\s*(?:awarded\s*)?[:=-]?\s*(\d{1,8}(?:\.\d{1,2})?)\b|\b(\d{1,8}(?:\.\d{1,2})?)\s+activity points?\b", joined, re.I)
    return {
        "activityPoints": float(points.group(1) or points.group(2)) if points else None,
        "eventName": event,
        "organizer": organizer,
        "recipientName": recipient,
        "dateSource": joined,
        "startTime": "",
        "endTime": "",
        "notes": "",
    }


def extract_metadata():
    payload = json.load(sys.stdin)
    raw = base64.b64decode(payload["fileBase64"], validate=True)
    text = ""
    if payload["mimeType"] == "application/pdf":
        import pymupdf
        document = pymupdf.open(stream=raw, filetype="pdf")
        text = "\n".join(page.get_text() for page in document[:4])
        if not text.strip():
            from rapidocr_onnxruntime import RapidOCR
            import numpy as np
            engine = RapidOCR()
            pages = []
            for page in document[:4]:
                pix = page.get_pixmap(matrix=pymupdf.Matrix(1.7, 1.7), alpha=False)
                image = np.frombuffer(pix.samples, dtype=np.uint8).reshape(pix.height, pix.width, pix.n)
                result, _ = engine(image)
                pages.extend(item[1] for item in (result or []))
            text = "\n".join(pages)
    else:
        from rapidocr_onnxruntime import RapidOCR
        import cv2
        import numpy as np
        image = cv2.imdecode(np.frombuffer(raw, dtype=np.uint8), cv2.IMREAD_COLOR)
        result, _ = RapidOCR()(image)
        text = "\n".join(item[1] for item in (result or []))
    if not text.strip():
        raise ValueError("No readable text found in the certificate")
    return metadata_from_text(text)


if __name__ == "__main__":
    try:
        with redirect_stdout(sys.stderr):
            metadata = extract_metadata()
        print(json.dumps(metadata))
    except Exception as error:
        print(str(error), file=sys.stderr)
        sys.exit(1)

#!/usr/bin/env python3
"""Build files/cv.pdf from _cv/cv.tex (needs pdflatex)."""
import pathlib
import shutil
import subprocess
import tempfile

ROOT = pathlib.Path(__file__).resolve().parent.parent

with tempfile.TemporaryDirectory() as tmp:
    subprocess.run(
        ["pdflatex", "-interaction=nonstopmode", "-halt-on-error",
         f"-output-directory={tmp}", str(ROOT / "_cv" / "cv.tex")],
        check=True, stdout=subprocess.DEVNULL,
    )
    shutil.copy(pathlib.Path(tmp) / "cv.pdf", ROOT / "files" / "cv.pdf")
print("wrote", ROOT / "files" / "cv.pdf")

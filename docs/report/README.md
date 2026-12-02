# Project report (IEEE format)

- `report.tex`: the report, IEEE conference format (`IEEEtran` class), diagrams drawn with TikZ/pgfplots.
- `report.pdf`: the compiled report.

## Rebuild the PDF

**Overleaf (easiest):** upload `report.tex` to a new project and compile (Overleaf has `IEEEtran`).

**Docker (as used for this repository):** the stock `texlive/texlive:latest-medium` image lacks the
`ieeetran` and `pgfplots` packages, so add them once:

```bash
docker run --name tex texlive/texlive:latest-medium tlmgr install ieeetran pgfplots
docker commit tex bmp-texlive-ieee:local && docker rm tex
docker run --rm -v "$PWD:/w" -w /w bmp-texlive-ieee:local sh -c "pdflatex report.tex && pdflatex report.tex"
```

(On Windows Git Bash put `MSYS_NO_PATHCONV=1` before `docker run`.)

## Before submitting

Fill in the placeholders: **[Supervisor name]** in the Acknowledgment, and add your e-mail
addresses under the author names if your department requires them.

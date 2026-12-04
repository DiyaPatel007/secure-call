# Project report (IEEE format)

- `report.tex`: the report, IEEE conference format (`IEEEtran` class). Small diagrams are drawn with
  TikZ/pgfplots; the architecture, flow and database diagrams and the app screenshots are PNG files in `figures/`.
- `figures/`: images used by the report. The diagrams are generated from the editable SVGs in
  `docs/diagrams/`; the screenshots come from a demonstration course with fictional people.
- `report.pdf`: the compiled report (16 pages: 9 pages of report, appendices with diagrams and screenshots, references).

## Rebuild the PDF

**Overleaf (easiest):** upload `report.tex` **and the `figures/` folder** to a new project and compile
(Overleaf has `IEEEtran`).

**Docker (as used for this repository):** the stock `texlive/texlive:latest-medium` image lacks the
`ieeetran` and `pgfplots` packages, so add them once:

```bash
docker run --name tex texlive/texlive:latest-medium tlmgr install ieeetran pgfplots
docker commit tex bmp-texlive-ieee:local && docker rm tex
docker run --rm -v "$PWD:/w" -w /w bmp-texlive-ieee:local sh -c "pdflatex report.tex && pdflatex report.tex"
```

(On Windows Git Bash put `MSYS_NO_PATHCONV=1` before `docker run`.)

## Before submitting

Add your e-mail addresses under the author names if your department requires them.

# eclipser.dev

The academic home page of Kangmin Kim, a small [Jekyll](https://jekyllrb.com/) site. English is at `/`, Korean at `/ko/`.
Both pages come from the same files in `_data/`, with the two languages side by side, so a change is made once.

## Changing what it says

Edit a file in `_data/` and push to `main`. The site is up a minute or two later. New entries go at the top.

**A news line** (`_data/news.yml`). The moon of that night is drawn from the date.

```yaml
- date: 2027-03-02
  en: Text in English, with [a link](https://example.com) if needed.
  ko: 한국어 문장.
```

**An award** (`_data/awards.yml`). The title links to `url`. `by` and `url` can be left out.

```yaml
- year: 2027
  url: https://example.com/results
  en:
    title: Name of the Contest, Gold Prize
    by: Who gave it
  ko:
    title: 대회 이름 금상
    by: 주최
```

**A project** (`_data/projects.yml`), **a course** (`teaching.yml`) or **an activity** (`activities.yml`).

```yaml
- period: 2027 Spring
  en:
    title: Name
    detail: One line about it
  ko:
    title: 이름
    detail: 한 줄 설명
```

**Research** (`_data/research.yml`) has `text` in place of `detail`. A period that ends in a dash, `"2026.12 -"`, is shown as "Since 2026.12".

| File | Holds |
| --- | --- |
| `_data/profile.yml` | name, role, bio, place, e-mail, links |
| `_data/labels.yml` | headings, buttons and the words on the chart |
| `_data/redirects.yml` | old addresses and where they lead now |

## The CV

`assets/pdf/cv.pdf` and `_data/cv.yml` are written by the CV repository when Overleaf pushes to it. Do not edit or move them.
It runs `tools/tex2cv.py` from here. When `_data/cv.yml` changes, `.github/workflows/cv-ko-sync.yml` proposes the Korean `_data/cv_ko.yml`
(`tools/translate_cv_ko.py`, terms in `tools/cv_ko_glossary.md`). The pages themselves only link to the PDF.

## The chart

`assets/js/sea.js` is the sea floor, a fixed function, and gradient descent on it. `chart.js` draws both, `page.js` puts them on the page.
The pages can be read without any script.

`assets/img/card.png` and `card-ko.png` (1200 x 630) are the pictures of a link preview. `assets/img/prof_pic.jpg` is not on the page, but other sites link to it.

## Building it here

```sh
bundle install
bundle exec jekyll serve   # http://localhost:4000
```

## Licence

The site began as [al-folio](https://github.com/alshedivat/al-folio) (MIT, see `LICENSE`). The type is IBM Plex (SIL Open Font License, `assets/fonts/LICENSE.txt`).

# Physio 101

A quiet, paper-and-ink study site for two MHR Physiology MCQ banks:

| Bank | Questions | Chapters |
| --- | ---: | ---: |
| Autonomic Nervous System | 236 | 8 |
| Blood | 185 | 9 |

**Live site:** https://mohasr.github.io/physio-101/

## What it does

- **First-visit setup** — choose language and dark/light mode once, with a live preview. Both can be changed later from the header.
- **Chapter practice** — work through one chapter at a time, with the answer checked immediately.
- **Explanations for every question** — a plain-language note on why the key is correct and why the other options are wrong.
- **Mixed practice** — 20 questions drawn from every chapter in a bank.
- **Full-bank practice** — all questions in one run.
- **Answer review** — filter the result by incorrect, unanswered, or correct questions.
- **Retry the misses** — start a new set containing only the questions you did not get right.
- **Review mode** — browse a chapter with the key shown, search question text, hide answers, and reveal them one by one.
- **Progress** — best and last scores per chapter, question mastery, and attempts are saved in the browser.
- **Dark by default** — a warm, low-glare dark theme with a light-mode toggle in the header. The choice is remembered.
- **Three interface languages** — English, Modern Standard Arabic, and Egyptian Arabic. Egyptian is the default; the choice is remembered. Questions and options stay in English so the exam wording is preserved.
- **Keyboard support** — `A`–`F` to choose, `Enter` to check/continue, arrow keys to move.

No account, no server, no build step. The whole site is plain HTML, CSS, and JavaScript.

## Analytics

The site includes the official Cloudflare Web Analytics beacon in `index.html`, loaded once with the site token. It records visits to the GitHub Pages site; it does not change any UI or quiz behaviour.

## Run locally

From this folder:

```powershell
python -m http.server 8000
```

Then open <http://127.0.0.1:8000/>.

## Notes on the answer key

The printed answer keys are used throughout. Four questions carry an editor’s note where the source key or wording conflicted with standard physiology:

| Question | Clarification |
| --- | --- |
| Autonomic Q24 | Ciliary ganglion is a **parasympathetic terminal ganglion** (source key was C). |
| Autonomic Q106 | Parasympathetic preganglionic fibres relay in **terminal ganglia** (source key was B). |
| Autonomic Q113 | Option C corrected to “Relay in terminal ganglia”. |
| Blood Q155 | Option D corrected to “activates protein C” (not protein S). |

The original key letter is recorded in the note wherever a key was changed.

Questions marked **★ Past exam** were flagged in the source bank. Two questions marked **Cancelled** were marked cancelled in the source and are kept for completeness.

## Data

The question data lives in `assets/data.js`, generated from the two source PDFs. Each question keeps its source number so it can be checked against the printed bank.

The short explanations live in `assets/explanations.js`. The Arabic and Egyptian versions are in `assets/explanations.ar.js` and `assets/explanations.arz.js`; the interface copy lives in `assets/i18n.js`. They were written for this site and are not part of the original PDFs.

## Credits

Questions and printed answer keys are from the MHR Physiology MCQ banks (*Autonomic* by Dr Maher and *Blood* by MHR). This is an unofficial study aid and is not affiliated with MHR.

The site code is free to reuse for personal study.

# DO NOT MAKE TOO MUCH NOTES

> You ask it to make a dish of stir-fried tomato and egg, but it decides to add Dongpo pork to the mix.
>
> You ask, "Was it really necessary to add Dongpo pork?"
>
> It replies, "You're right," and removes the pork.
>
> You say, "Great—go ahead and submit a PR."
>
> When you check, the PR is titled "Stir-fried tomato and egg (without Dongpo pork)," and it includes a lengthy, detailed explanation of why this dish doesn't need Dongpo pork.

This project is designed to check for excessive comments in a repository and provide friendly guidance to an AI on how to address them.

[中文 README](./README.zh.md) | English README

## Install and run

```sh
npm install -g do-not-make-too-much-notes
dnmtmn .
dnmtmn ./project --format ai
dnmtmn ./project --format json --all
dnmtmn ./project --format human --lang zh
dnmtmn --help --all  # Print README.md and SKILL.md in full
```

## Thresholds

```sh
dnmtmn config --global totalRatio=15% words=150
dnmtmn config ./project --project fileRatio=25% lowShare=.85
dnmtmn config ./project
```

| Key | Default | Meaning |
| --- | ---: | --- |
| `lowRatio` | 10% | Cutoff for a low-comment file |
| `lowShare` | 80% | Minimum share of low-comment files |
| `fileRatio` | 30% | Maximum comment density in any file |
| `totalRatio` | 15% | Maximum repository-wide comment density |
| `hanzi` | 50 | Maximum Han characters per block |
| `words` | 150 | Maximum English words per block |

## Build and distribute

```sh
npm ci
npm run build
node dist/bin/dnmtmn.min.js . --force
```

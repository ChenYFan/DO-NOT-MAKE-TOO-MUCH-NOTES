# DO NOT MAKE TOO MUCH NOTES

> 你让它做一盘番茄炒蛋，它往里还加了东坡肉。
> 
> 你问：“有必要加东坡肉吗？”
>
> 它说：“你说得对。” 然后把东坡肉去掉。
>
> 你说：“好，你提个 PR 吧。”
>
> 再一看，它的 PR 标题写着：「番茄炒蛋（无东坡肉）」，而且注释里还长篇大论解释为什么这道菜不需要加东坡肉

本项目旨在检查代码仓库中是否存在过多的注释，并就如何处理这些注释向 AI 提供友好的指导。

中文 README | [English README](./README.md)

## 安装与运行

```sh
npm install -g do-not-make-too-much-notes
dnmtmn .
dnmtmn ./project --format ai
dnmtmn ./project --format json --all
dnmtmn ./project --format human --lang zh
dnmtmn --help --all  # 输出完整的 README.md 和 SKILL.md
```

## 阈值设置

```sh
dnmtmn config --global totalRatio=15% words=150
dnmtmn config ./project --project fileRatio=25% lowShare=.85
dnmtmn config ./project
```

| 参数 | 默认阈值 | 含义 |
| --- | ---: | --- |
| `lowRatio` | 10% | 判定为“低注释率文件”的阈值 |
| `lowShare` | 80% | 低注释率文件所占比例的最低要求 |
| `fileRatio` | 30% | 单个文件中的最高注释密度 |
| `totalRatio` | 15% | 整个代码仓库的最高注释密度 |
| `hanzi` | 50 | 每个代码块中允许的最大汉字数量 |
| `words` | 150 | 每个代码块中允许的最大英文单词数量 |

## 构建与发布

```sh
npm ci
npm run build
node dist/bin/dnmtmn.min.js . --force
```

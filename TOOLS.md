# Tools Guide

## 文件操作

### read_file
读取文件内容。大文件用 `offset` + `limit` 分段读取。
```
read_file({ path: "src/app/page.tsx" })
read_file({ path: "data.json", offset: 100, limit: 50 })
```

### write_file
写入或创建文件，自动创建父目录。
```
write_file({ path: "src/utils/helpers.ts", content: "..." })
```

### grep
正则搜索文件内容。支持 glob 过滤和上下文行数。
```
grep({ pattern: "export function", glob: "*.ts", path: "src/lib" })
```

### list_files
列出目录内容。支持递归和 glob 模式。
```
list_files({ path: "src", recursive: true, pattern: "*.tsx" })
```

## 命令执行

### run_command
执行 shell 命令。用于 git、npm、构建工具等。
```
run_command({ command: "git status" })
run_command({ command: "pnpm build", timeout: 120000 })
```

## 网络

### web_search
搜索网络信息，返回文本结果。

### web_fetch
抓取 URL 内容，返回清洗后的文本。

## 工具

### calculator
计算数学表达式。
```
calculator({ expression: "2 ** 10 + 3 * 4" })
```

### image_analyze
分析图片内容（截图、设计稿等）。

### browser
启动无头浏览器访问网页，获取截图和交互。

## 记忆

### memory_search
搜索知识库中的相关文档和笔记。

### memory_get
按路径和行号范围读取记忆源文件的特定段落。

### memory_write
将记忆条目保存到持久化知识库（memory/YYYY-MM-DD.md）。

## 多智能体

### sessions_spawn
启动子会话，让另一个智能体处理特定任务。

### agents_list
列出所有可用智能体及其配置。

## 定时任务

### manage_cron
创建、更新、删除定时任务。

## 使用原则

1. **先读后写**: 修改文件前必须先读取。
2. **先搜后问**: 不确定的信息先搜索知识库和网络。
3. **小步修改**: 精确编辑优于整文件重写。
4. **验证结果**: 执行命令后检查输出。
5. **谨慎危险操作**: write_file 和 run_command 标记为危险工具，涉及删除/覆盖时先确认。

// 门禁运行上下文：所有门禁只经 ctx 触碰文件系统与子进程，判据因此可被单测用临时目录复现。
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'

/** 跨平台统一成 forward slash：门禁输出与基线键都用它，Windows 反斜杠会让键漂移。 */
export function toPosix(p) {
  return p.split(path.sep).join('/')
}

/** 目录遍历默认跳过的名字：依赖 / 产物 / 版本库 / 临时目录。 */
const DEFAULT_SKIP_DIRS = [
  'node_modules',
  '.git',
  'dist',
  'out',
  'target',
  '.venv',
  'coverage',
  '.tmp',
  'generated',
  'gen',
]

/**
 * 创建门禁上下文。
 * why 只看这一层：门禁判据全部通过 ctx 操作文件系统，单测可以传一个临时 root 把同一份判据跑在假目录上。
 */
export function createContext(options = {}) {
  const root = path.resolve(options.root ?? process.cwd())
  const args = Array.isArray(options.args) ? options.args : []

  const abs = (rel) => (path.isAbsolute(rel) ? rel : path.join(root, rel))
  const rel = (p) => toPosix(path.relative(root, path.resolve(p)))

  function exists(relPath) {
    return fs.existsSync(abs(relPath))
  }
  function isDir(relPath) {
    try {
      return fs.statSync(abs(relPath)).isDirectory()
    } catch {
      return false
    }
  }
  function isFile(relPath) {
    try {
      return fs.statSync(abs(relPath)).isFile()
    } catch {
      return false
    }
  }
  function readFile(relPath) {
    return fs.readFileSync(abs(relPath), 'utf8')
  }
  function readMaybe(relPath) {
    try {
      return fs.readFileSync(abs(relPath), 'utf8')
    } catch {
      return null
    }
  }
  function readJson(relPath) {
    return JSON.parse(readFile(relPath))
  }
  function listDir(relPath) {
    return fs.readdirSync(abs(relPath), { withFileTypes: true })
  }
  function listDirs(relPath) {
    if (!isDir(relPath)) return []
    return listDir(relPath)
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort()
  }

  /** 递归列出目录下的文件（返回 root 相对 posix 路径，已排序）。 */
  function walk(relDir, opts = {}) {
    const skip = new Set(opts.skipDirs ?? DEFAULT_SKIP_DIRS)
    const startAbs = abs(relDir)
    const out = []
    const rec = (dirAbs) => {
      let entries
      try {
        entries = fs.readdirSync(dirAbs, { withFileTypes: true })
      } catch {
        return
      }
      for (const entry of entries) {
        const childAbs = path.join(dirAbs, entry.name)
        if (entry.isDirectory()) {
          // 点目录（.git/.probe 等）是工具/临时态，不参与门禁扫描。
          if (skip.has(entry.name) || entry.name.startsWith('.')) continue
          rec(childAbs)
        } else if (entry.isFile()) {
          out.push(rel(childAbs))
        }
      }
    }
    rec(startAbs)
    out.sort()
    return out
  }

  /** 递归列出目录下指定扩展名的文件。exts 不带点（如 ['ts','vue']）。 */
  function listFiles(relDir, opts = {}) {
    const exts = opts.exts ? new Set(opts.exts.map((e) => String(e).replace(/^\./, ''))) : null
    return walk(relDir, opts).filter((p) => {
      if (!exts) return true
      const ext = p.includes('.') ? p.slice(p.lastIndexOf('.') + 1) : ''
      return exts.has(ext)
    })
  }

  /** 一次合并多个根的清单（去重排序）；根不存在时跳过而不是报错（调用方按需自己断言根存在）。 */
  function collect(relDirs, opts = {}) {
    const seen = new Set()
    for (const dir of relDirs) {
      if (!isDir(dir)) continue
      for (const file of listFiles(dir, opts)) seen.add(file)
    }
    return [...seen].sort()
  }

  /** 运行一个 Node 子进程（门禁自带自测 / 生成物校验用）。 */
  function runNode(nodeArgs, opts = {}) {
    const result = spawnSync(process.execPath, nodeArgs, {
      cwd: opts.cwd ? abs(opts.cwd) : root,
      encoding: 'utf8',
      env: { ...process.env, ...(opts.env ?? {}) },
    })
    return {
      status: result.status,
      stdout: result.stdout ?? '',
      stderr: result.stderr ?? '',
      error: result.error ? String(result.error.message) : null,
    }
  }

  return {
    root,
    args,
    abs,
    rel,
    exists,
    isDir,
    isFile,
    readFile,
    readMaybe,
    readJson,
    listDir,
    listDirs,
    walk,
    listFiles,
    collect,
    runNode,
    hasFlag: (flag) => args.includes(flag),
  }
}

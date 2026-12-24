// Copyright (C) 2026 ApricotLemonTea
// SPDX-License-Identifier: GPL-3.0-only

const esbuild = require('esbuild'),
  fs = require('fs')
const { compile } = require('@vue/compiler-dom')
const path = require('path')
const ui = path.resolve(process.argv[2] || 'ui')
const release = fs.readFileSync('release.ps1', 'utf8')
const version = release.match(/^\$version\s*=\s*(['"])(\d+\.\d+(?:\.\d+)?)\1[ \t]*$/m)?.[2]
if (!version) throw new Error('Invalid $version in release.ps1')
const versionLabel = 'Version ' + version

function syncVersion(file, pattern, replacement) {
  const original = fs.readFileSync(file, 'utf8')
  if (!pattern.test(original)) throw new Error('Missing version in ' + file)
  const updated = original.replace(pattern, replacement)
  if (updated !== original) fs.writeFileSync(file, updated)
}

const template = fs.readFileSync('src/view.html', 'utf8')
const code = compile(template, { mode: 'module' }).code

esbuild.buildSync({
  stdin: {
    contents: code + '\n' + fs.readFileSync('src/app.ts', 'utf8'),
    resolveDir: require('path').resolve('src'),
    loader: 'ts'
  },
  bundle: true,
  minify: true,
  outfile: path.join(ui, 'app.js'),
  define: {
    __VERSION_LABEL__: JSON.stringify(versionLabel),
    __GPL_TEXT__: JSON.stringify(fs.readFileSync('LICENSE', 'utf8')),
    __VUE_OPTIONS_API__: 'true',
    __VUE_PROD_DEVTOOLS__: 'false',
    __VUE_PROD_HYDRATION_MISMATCH_DETAILS__: 'false'
  }
})

if (ui !== path.resolve('ui')) {
  fs.copyFileSync('ui/index.html', path.join(ui, 'index.html'))
}
fs.copyFileSync('src/style.css', path.join(ui, 'style.css'))
fs.copyFileSync('src/diary.ico', path.join(ui, 'diary.ico'))

if (process.argv.includes('--smoke')) {
  const smoke = fs.readFileSync('src/smoke.js', 'utf8')
  fs.writeFileSync(path.join(ui, 'smoke.js'), `const __VERSION_LABEL__ = ${JSON.stringify(versionLabel)};\n${smoke}`)
}

// Only touch the current version, never historical releases or demo filenames.
for (const file of ['README.md', 'README.ja.md', 'README.en.md']) {
  if (fs.existsSync(file)) syncVersion(file, /^(# [^\r\n]+ · )Version [\d.]+/m, '$1' + versionLabel)
}
const changes = 'docs/3_修改事项.md'
if (fs.existsSync(changes)) {
  syncVersion(changes, /^当前版本 \*\*[\d.]+\*\*/m, `当前版本 **${version}**`)
  syncVersion(changes, /功能说明以 [\d.]+ 版为准/, `功能说明以 ${version} 版为准`)
}

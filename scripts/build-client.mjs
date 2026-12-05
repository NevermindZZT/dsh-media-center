import fs from 'node:fs';
import path from 'node:path';

/**
 * dsh-media-center 客户端构建：零依赖拼接。
 *
 * DSH 的 client 是一包一 bundle，运行时不支持从源码里 require 相对文件，
 * 因此源码按功能拆成 src/client/*.js，发布前按文件名顺序拼接为 client.js。
 * 拼接保留同一个 factory 闭包语义，不引入打包器、不引入任何运行时依赖。
 */
const ROOT = path.resolve(import.meta.dirname, '..');
const PARTS_DIR = path.join(ROOT, 'src/client');
const OUTPUT = path.join(ROOT, 'client.js');

export function buildClient() {
  const parts = fs.readdirSync(PARTS_DIR)
    .filter(name => name.endsWith('.js'))
    .sort();
  if (!parts.length) throw new Error('src/client 下没有任何部件文件');

  const body = parts
    .map(name => fs.readFileSync(path.join(PARTS_DIR, name), 'utf8').replace(/\r\n/g, '\n'))
    .join('');

  // 统一收尾：文件以单个换行结束，避免出现空行导致 diff --check 报警。
  return { parts, content: `${body.replace(/\n+$/, '')}\n` };
}

if (import.meta.filename === process.argv[1]) {
  const { parts, content } = buildClient();
  const check = process.argv.includes('--check');
  if (check) {
    const current = fs.existsSync(OUTPUT) ? fs.readFileSync(OUTPUT, 'utf8') : '';
    if (current !== content) {
      console.error('client.js 与 src/client/ 部件不一致，请运行 npm run build:client');
      process.exit(1);
    }
    console.log(`client.js 与 ${parts.length} 个部件一致`);
  } else {
    fs.writeFileSync(OUTPUT, content);
    console.log(`client.js 已生成（${parts.length} 个部件，${content.length} 字节）`);
  }
}

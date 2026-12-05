import { createFeatureModules } from '../modules/registry.js';

const OUTPUT = {
  schema: { type: 'object' },
  render(args, value) {
    const text = typeof value === 'string' ? value : JSON.stringify(value, null, 2);
    return [{ type: 'text', text }];
  }
};

/**
 * 把所有功能模块声明的工具注册到 DSH 运行时。
 * 本文件只负责注册与注销，不包含任何具体工具定义。
 *
 * 可以直接传服务对象（测试与旧调用方），也可以传已组装好的 modules。
 */
export function registerMediaCenterTools(ctx, { modules, ...services }) {
  if (!ctx.tools || typeof ctx.tools.register !== 'function') {
    return () => {};
  }

  const featureModules = modules || createFeatureModules(services);
  const disposers = [];
  for (const module of featureModules) {
    for (const definition of module.tools || []) {
      disposers.push(ctx.tools.register({ ...definition, output: OUTPUT }));
    }
  }

  return () => {
    for (const dispose of disposers) {
      try { dispose(); } catch {}
    }
  };
}

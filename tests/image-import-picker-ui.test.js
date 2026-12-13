import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

/**
 * 图片库导入必须复用视频库那套图形化目录选择器。
 * 历史上图片库只有一个「绝对路径」输入框，和视频库的浏览体验割裂。
 */
const source = fs.readFileSync(new URL('../client.js', import.meta.url), 'utf8');
const start = source.indexOf('function ImageLibraryWorkbench');
const imagePart = start >= 0 ? source.slice(start) : '';

test('image library imports through the shared directory browser', () => {
  assert.ok(imagePart, 'ImageLibraryWorkbench not found in client bundle');
  for (const marker of [
    'renderAssetImportDialog',
    'renderImportMethodTabs',
    'useDirectoryBrowser',
    'renderBrowserShortcuts',
    'renderBrowserPathBar',
    'browserPanelStyle',
    'renderBrowserFolderRow'
  ]) {
    assert.ok(imagePart.includes(marker), `image library should reuse ${marker}`);
  }
});

test('image library no longer shows a bare path input in the sidebar', () => {
  assert.equal(imagePart.includes("placeholder: '导入目录绝对路径'"), false);
  assert.ok(imagePart.includes('导入图片目录'));
  assert.ok(imagePart.includes('导入当前目录'));
});

test('albums can be created by hand and imports target several directories', () => {
  assert.ok(imagePart.includes('新建相册'), 'sidebar must offer a root-level album button');
  assert.ok(imagePart.includes('新建子相册'));
  assert.ok(imagePart.includes('directory_paths'), 'import must send every selected directory');
  assert.ok(imagePart.includes('importDirSelection'));
  assert.ok(imagePart.includes('导入所选目录'));
  assert.ok(imagePart.includes('已并入当前相册'), 'adoption result must be reported to the user');
});

test('image grid paginates instead of silently stopping at 120 cards', () => {
  assert.ok(imagePart.includes('IMAGE_PAGE_SIZE'));
  assert.ok(imagePart.includes('加载更多'), 'grid must offer a load-more control');
  assert.ok(imagePart.includes('loadImages({ append: true })'), 'load-more appends the next page');
});

test('image cards keep a stable box so captions are not clipped', () => {
  assert.ok(imagePart.includes("aspectRatio: '4 / 3'"), 'thumbnail box must use aspect-ratio');
  assert.equal(imagePart.includes("paddingTop: '75%'"), false, 'percentage padding breaks intrinsic sizing');
  assert.ok(imagePart.includes('onError'), 'a failed lazy thumbnail falls back to a placeholder');
});

test('the detail panel is an overlay drawer, so opening a photo never reflows the grid', () => {
  assert.ok(imagePart.includes("'图片详情'"));
  assert.ok(imagePart.includes("position: 'fixed', top: 0, right: 0, bottom: 0"));
});

test('the shared browser atoms live in one place', () => {
  const sharedStart = source.indexOf('function renderBrowserShortcuts');
  const sharedEnd = source.indexOf('function useDirectoryBrowser');
  assert.ok(sharedStart >= 0 && sharedEnd > sharedStart, 'shared browser atoms must exist');
  const videoStart = source.indexOf('function MediaCenterWorkbench');
  const videoPart = videoStart >= 0 ? source.slice(videoStart) : '';
  assert.ok(videoPart.includes('renderBrowserShortcuts('), 'video import must use the same shortcuts renderer');
  assert.ok(videoPart.includes('renderBrowserPathBar('), 'video import must use the same path bar');
});

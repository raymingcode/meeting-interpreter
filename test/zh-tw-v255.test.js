import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {toTaiwanTraditional,zhTwAvailable} from '../zh-tw.js';
test('V2.5.5: recognised Simplified Chinese becomes Taiwan Traditional; English untouched',()=>{
  assert.equal(zhTwAvailable(),true);
  assert.equal(toTaiwanTraditional('我们这周的 CMP slurry测试结果很好，请 supply chain先准备 BaTiO3的库存。'),
    '我們這週的 CMP slurry測試結果很好，請 supply chain先準備 BaTiO3的庫存。');
  assert.equal(toTaiwanTraditional('软件 内存 视频 网络 数据库'),'軟體 記憶體 影片 網路 資料庫');
  assert.equal(toTaiwanTraditional('The MLCC reliability test passed.'),'The MLCC reliability test passed.');
  assert.equal(toTaiwanTraditional('我們這週的測試結果很好。'),'我們這週的測試結果很好。','already Traditional stays');
  assert.equal(toTaiwanTraditional(''),'');assert.equal(toTaiwanTraditional(null),'');
});
test('V2.5.5: live captions and final transcripts both pass through the conversion',()=>{
  const src=readFileSync(new URL('../server.js',import.meta.url),'utf8');
  assert.equal((src.match(/text:toTaiwanTraditional\(\[\.\.\.partials\.values\(\)\]\.join\(' '\)\)/g)||[]).length,2);
  assert.match(src,/event\.transcript=toTaiwanTraditional\(event\.transcript\);[^\n]*\n\s*if\(\(event\.transcript\|\|''\)\.trim\(\)\)logMeeting/);
});

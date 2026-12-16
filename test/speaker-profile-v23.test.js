import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeSpeakerProfile, transcriptionHintsV23,sourceLanguageV23,contextForTranslationV23} from '../speaker-profile-v23.js';
test('profile sanitization does not allow arbitrary client inputs',()=>{
 assert.equal(normalizeSpeakerProfile('english-id'),'english-id');
 assert.equal(normalizeSpeakerProfile('evil'),'auto');
});
test('accent context is English, not Bahasa, and remains bilingual',()=>{
 const p=transcriptionHintsV23('english-id','MLCC\nCMP slurry\n<script>\nTiO2');
 assert.deepEqual(p.languages,['en','zh-tw']);
 assert.equal(p.delay,'medium');
 assert.ok(p.prompt.includes('NOT Bahasa Indonesia'));
 assert.deepEqual(p.keywords,['MLCC','CMP slurry','TiO2']);
 assert.deepEqual(transcriptionHintsV23('auto').languages,['en','zh-tw']);
 assert.match(contextForTranslationV23('english-id').accent_context,/English/);
});
test('Chinese-led code switching stays Chinese',()=>{
 assert.equal(sourceLanguageV23('我們今天要 review MLCC 的 CMP slurry 配方','english-id'),'zh');
 assert.equal(sourceLanguageV23('Okay, 我們今天討論 PAA-co-MA 和 MLCC','english-id'),'zh');
 assert.equal(sourceLanguageV23('請確認 TiO2 particle size','english-id'),'zh');
});
test('English-led Indonesian accented English stays English with Mandarin insertions',()=>{
 assert.equal(sourceLanguageV23('We should review 這個配方 for the next trial','auto'),'en');
 assert.equal(sourceLanguageV23('I think our product is ready for testing.','english-id'),'en');
 assert.equal(sourceLanguageV23('The CMP slurry needs better dispersion 和 stability','english-id'),'en');
});
test('Chinese-only and English-only remain correctly classified even in opposite priority',()=>{
 assert.equal(sourceLanguageV23('請問今天要討論什麼','english-id'),'zh');
 assert.equal(sourceLanguageV23('We should adjust the dosage','zh-first'),'en');
 assert.equal(sourceLanguageV23('','english-id'),'unknown');
});

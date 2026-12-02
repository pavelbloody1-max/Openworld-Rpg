import assert from 'node:assert/strict';
import { test } from 'node:test';
import { gzipSync, gunzipSync } from 'node:zlib';
import { gzipSave, gunzipSave, isGzipSave } from '../dist/game/archive.js';

const text=JSON.stringify({name:'Долина 🌿',journal:'летопись\n'.repeat(60_000)});
const externalArchive=() => new Blob([gzipSync(text)]);

test('экспорт записывает стандартный gzip с исходным текстом UTF-8',async()=>{
  const archive=await gzipSave(text,64*1024);
  assert.equal(archive.type,'application/gzip');
  assert.equal(await isGzipSave(archive),true);
  assert.equal(await isGzipSave(new Blob([text],{type:'application/gzip'})),false);
  assert.equal(await isGzipSave(new Blob([Uint8Array.of(0x1f)])),false);
  assert.equal(gunzipSync(Buffer.from(await archive.arrayBuffer())).toString('utf8'),text);
});

test('импорт читает gzip без подсказки MIME и контролирует размер в байтах UTF-8',async()=>{
  const archive=externalArchive();
  assert.equal(await isGzipSave(archive),true);
  const bytes=Buffer.byteLength(text);
  assert.equal(await gunzipSave(archive,bytes),text);
  await assert.rejects(gunzipSave(archive,bytes-1),/размер/iu);
});

test('экспорт проверяет верхнюю границу сжатого архива',async()=>{
  const {size}=await gzipSave(text,64*1024);
  assert.equal((await gzipSave(text,size)).size,size);
  await assert.rejects(gzipSave(text,size-1),/размер/iu);
});

test('импорт отклоняет усечённый gzip и ошибку контрольной суммы',async()=>{
  const archive=externalArchive();
  await assert.rejects(gunzipSave(archive.slice(0,archive.size-1),2**20),/архив/iu);
  const bytes=new Uint8Array(await archive.arrayBuffer());
  bytes[bytes.length-8]^=0xff;
  await assert.rejects(gunzipSave(new Blob([bytes]),2**20),/архив/iu);
});

test('импорт отклоняет недопустимые последовательности UTF-8',async()=>{
  const archive=new Blob([gzipSync(Uint8Array.of(0xc3,0x28))]);
  await assert.rejects(gunzipSave(archive,100),/читается/iu);
});

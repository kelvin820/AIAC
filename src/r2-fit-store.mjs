const prefix = 'aiac/fit/';

export function r2FitStore(bucket) {
  function keyFor(hash) {
    if (!/^[a-f0-9]{64}$/.test(hash)) throw Error('FIT 檔案識別碼不正確。');
    return prefix + hash + '.fit';
  }
  function requireBucket() {
    if (!bucket) throw Error('FIT 檔案儲存尚未開啟，這份檔案沒有匯入。其他功能照常使用。');
  }
  return {
    async read(hash) {
      requireBucket();
      const object = await bucket.get(keyFor(hash));
      if (!object) throw Error('找不到原始 FIT，請重新匯入。');
      return Buffer.from(await object.arrayBuffer());
    },
    async save(hash, bytes) {
      requireBucket();
      await bucket.put(keyFor(hash), bytes, {httpMetadata:{contentType:'application/octet-stream'}});
    },
    async clear() {
      if (!bucket) return;
      // List afresh after removing each batch so deleted objects cannot move the cursor.
      for (;;) {
        const {objects} = await bucket.list({prefix, limit:1000});
        if (!objects.length) return;
        await bucket.delete(objects.map(object => object.key));
      }
    },
  };
}

# 示範人體的製作方式

`public/body/` 的模型與貼圖由這裡的腳本產生。平常開發不需要重做；只有要改體型或肌肉分布時才用。

需要 Blender 5.3 與 [MPFB 2.0.18](https://extensions.blender.org/add-ons/mpfb/)（SHA-256 `c075b3e9b94b8e5556a5f03f4653602d02ea306de08126e8f55ed6dee28a2dad`）。`OUT` 為暫存資料夾的絕對路徑。

```bash
blender -b --python scripts/body/human.py -- OUT                          # 人體與骨架
blender -b OUT/human.blend --python scripts/body/paint.py -- OUT 2048     # 肌肉分布（muscles.py）
blender -b --python scripts/body/bake.py -- OUT                           # 法線、明暗、部位圖
blender -b OUT/human.blend --python scripts/body/export.py -- OUT public/body
```

- `muscles.py`：每條肌肉的邊界，用骨頭上的位置與角度描述。這是示意圖，不是醫學解剖模型。
- 不要改用 Z-Anatomy：它的授權說明要求使用其模型的 App 以相同授權公開程式碼，或另購商業授權。

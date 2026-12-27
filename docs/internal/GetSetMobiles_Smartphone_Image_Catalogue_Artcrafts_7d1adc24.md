# GetSetMobiles — Smartphone Image & Model Catalogue (Artcrafts Import Brief)

**Version:** 1.0  
**Coverage:** Popular India-market smartphones, primarily 2023–2026 launches (curated starter catalogue; not every phone ever sold).  
**Purpose:** Match every product card to the correct phone model and obtain accurate, usable product images.

## Critical image-matching instructions
1. Treat the exact brand + full model name as the identity key. Never substitute a similar-looking model.
2. Search manufacturer product pages first, then authorised retailers/distributors and image libraries whose licence permits the intended use.
3. Flipkart, Amazon and other marketplaces may be used to identify a model or locate its official product listing. Do **not** download, hotlink, scrape, or reuse their seller photos unless GetSetMobiles has permission or a licence that permits reuse.
4. Prefer manufacturer press/product images or retailer assets with explicit permission for reuse. Record source page, image owner, licence/permission, retrieval date and attribution requirements for every asset.
5. If no permitted image is available, create an original neutral 3D/mockup render based on verified official reference photos. Label it as an illustrative render, not an official photo.
6. Do not invent unseen angles. If only front and rear images exist, store only those views; mark other angles unavailable rather than generating inaccurate camera/button/port details.
7. Match the exact colour variant. Do not mix images from different colours or generations.
8. Keep product images clean: plain/transparent or neutral background, full device visible, no watermark, no promotional text, no unrelated accessories.

## Required image views per model
- `front`: screen/display view
- `rear`: back panel and camera module
- `left`: left frame/side buttons
- `right`: right frame/buttons
- `top`: top edge
- `bottom`: charging port, speaker and microphone openings
- `front_3q`: front three-quarter angle
- `rear_3q`: rear three-quarter angle

## Required record fields
For each model, create one record with: `brand`, `model_name`, `model_year`, `market`, `colour_variant`, `official_product_url`, `image_assets[]`, and `verification_status`.
Each `image_assets[]` entry should contain: `view`, `image_url_or_local_path`, `source_page_url`, `rights_status`, `attribution`, `colour_variant`, and `verified_model_match`.

## Model catalogue and exact image-search queries
Use each query as a discovery query only. Before importing an image, verify the model, angle, colour and reuse rights.

### Apple
- **iPhone 13** — [Find matching product images](https://www.google.com/search?tbm=isch&q=Apple%20iPhone%2013%20official%20product%20images%20front%20back%20side%20views)
- **iPhone 14** — [Find matching product images](https://www.google.com/search?tbm=isch&q=Apple%20iPhone%2014%20official%20product%20images%20front%20back%20side%20views)
- **iPhone 15** — [Find matching product images](https://www.google.com/search?tbm=isch&q=Apple%20iPhone%2015%20official%20product%20images%20front%20back%20side%20views)
- **iPhone 15 Plus** — [Find matching product images](https://www.google.com/search?tbm=isch&q=Apple%20iPhone%2015%20Plus%20official%20product%20images%20front%20back%20side%20views)
- **iPhone 15 Pro** — [Find matching product images](https://www.google.com/search?tbm=isch&q=Apple%20iPhone%2015%20Pro%20official%20product%20images%20front%20back%20side%20views)
- **iPhone 15 Pro Max** — [Find matching product images](https://www.google.com/search?tbm=isch&q=Apple%20iPhone%2015%20Pro%20Max%20official%20product%20images%20front%20back%20side%20views)
- **iPhone 16** — [Find matching product images](https://www.google.com/search?tbm=isch&q=Apple%20iPhone%2016%20official%20product%20images%20front%20back%20side%20views)
- **iPhone 16 Plus** — [Find matching product images](https://www.google.com/search?tbm=isch&q=Apple%20iPhone%2016%20Plus%20official%20product%20images%20front%20back%20side%20views)
- **iPhone 16 Pro** — [Find matching product images](https://www.google.com/search?tbm=isch&q=Apple%20iPhone%2016%20Pro%20official%20product%20images%20front%20back%20side%20views)
- **iPhone 16 Pro Max** — [Find matching product images](https://www.google.com/search?tbm=isch&q=Apple%20iPhone%2016%20Pro%20Max%20official%20product%20images%20front%20back%20side%20views)
- **iPhone 17** — [Find matching product images](https://www.google.com/search?tbm=isch&q=Apple%20iPhone%2017%20official%20product%20images%20front%20back%20side%20views)
- **iPhone 17 Pro** — [Find matching product images](https://www.google.com/search?tbm=isch&q=Apple%20iPhone%2017%20Pro%20official%20product%20images%20front%20back%20side%20views)
- **iPhone 17 Pro Max** — [Find matching product images](https://www.google.com/search?tbm=isch&q=Apple%20iPhone%2017%20Pro%20Max%20official%20product%20images%20front%20back%20side%20views)

### Samsung
- **Galaxy S23** — [Find matching product images](https://www.google.com/search?tbm=isch&q=Samsung%20Galaxy%20S23%20official%20product%20images%20front%20back%20side%20views)
- **Galaxy S23 Ultra** — [Find matching product images](https://www.google.com/search?tbm=isch&q=Samsung%20Galaxy%20S23%20Ultra%20official%20product%20images%20front%20back%20side%20views)
- **Galaxy S24** — [Find matching product images](https://www.google.com/search?tbm=isch&q=Samsung%20Galaxy%20S24%20official%20product%20images%20front%20back%20side%20views)
- **Galaxy S24 Ultra** — [Find matching product images](https://www.google.com/search?tbm=isch&q=Samsung%20Galaxy%20S24%20Ultra%20official%20product%20images%20front%20back%20side%20views)
- **Galaxy S25** — [Find matching product images](https://www.google.com/search?tbm=isch&q=Samsung%20Galaxy%20S25%20official%20product%20images%20front%20back%20side%20views)
- **Galaxy S25 Ultra** — [Find matching product images](https://www.google.com/search?tbm=isch&q=Samsung%20Galaxy%20S25%20Ultra%20official%20product%20images%20front%20back%20side%20views)
- **Galaxy A15 5G** — [Find matching product images](https://www.google.com/search?tbm=isch&q=Samsung%20Galaxy%20A15%205G%20official%20product%20images%20front%20back%20side%20views)
- **Galaxy A16 5G** — [Find matching product images](https://www.google.com/search?tbm=isch&q=Samsung%20Galaxy%20A16%205G%20official%20product%20images%20front%20back%20side%20views)
- **Galaxy A26 5G** — [Find matching product images](https://www.google.com/search?tbm=isch&q=Samsung%20Galaxy%20A26%205G%20official%20product%20images%20front%20back%20side%20views)
- **Galaxy A36 5G** — [Find matching product images](https://www.google.com/search?tbm=isch&q=Samsung%20Galaxy%20A36%205G%20official%20product%20images%20front%20back%20side%20views)
- **Galaxy A56 5G** — [Find matching product images](https://www.google.com/search?tbm=isch&q=Samsung%20Galaxy%20A56%205G%20official%20product%20images%20front%20back%20side%20views)
- **Galaxy Z Flip6** — [Find matching product images](https://www.google.com/search?tbm=isch&q=Samsung%20Galaxy%20Z%20Flip6%20official%20product%20images%20front%20back%20side%20views)
- **Galaxy Z Fold6** — [Find matching product images](https://www.google.com/search?tbm=isch&q=Samsung%20Galaxy%20Z%20Fold6%20official%20product%20images%20front%20back%20side%20views)
- **Galaxy Z Flip7** — [Find matching product images](https://www.google.com/search?tbm=isch&q=Samsung%20Galaxy%20Z%20Flip7%20official%20product%20images%20front%20back%20side%20views)
- **Galaxy Z Fold7** — [Find matching product images](https://www.google.com/search?tbm=isch&q=Samsung%20Galaxy%20Z%20Fold7%20official%20product%20images%20front%20back%20side%20views)

### OnePlus
- **OnePlus 11 5G** — [Find matching product images](https://www.google.com/search?tbm=isch&q=OnePlus%20OnePlus%2011%205G%20official%20product%20images%20front%20back%20side%20views)
- **OnePlus 12 5G** — [Find matching product images](https://www.google.com/search?tbm=isch&q=OnePlus%20OnePlus%2012%205G%20official%20product%20images%20front%20back%20side%20views)
- **OnePlus 13 5G** — [Find matching product images](https://www.google.com/search?tbm=isch&q=OnePlus%20OnePlus%2013%205G%20official%20product%20images%20front%20back%20side%20views)
- **OnePlus Nord 3 5G** — [Find matching product images](https://www.google.com/search?tbm=isch&q=OnePlus%20OnePlus%20Nord%203%205G%20official%20product%20images%20front%20back%20side%20views)
- **OnePlus Nord 4 5G** — [Find matching product images](https://www.google.com/search?tbm=isch&q=OnePlus%20OnePlus%20Nord%204%205G%20official%20product%20images%20front%20back%20side%20views)
- **OnePlus Nord 5 5G** — [Find matching product images](https://www.google.com/search?tbm=isch&q=OnePlus%20OnePlus%20Nord%205%205G%20official%20product%20images%20front%20back%20side%20views)
- **OnePlus Nord CE4 5G** — [Find matching product images](https://www.google.com/search?tbm=isch&q=OnePlus%20OnePlus%20Nord%20CE4%205G%20official%20product%20images%20front%20back%20side%20views)
- **OnePlus Nord CE5 5G** — [Find matching product images](https://www.google.com/search?tbm=isch&q=OnePlus%20OnePlus%20Nord%20CE5%205G%20official%20product%20images%20front%20back%20side%20views)

### Xiaomi / Redmi
- **Xiaomi 13 Pro** — [Find matching product images](https://www.google.com/search?tbm=isch&q=Xiaomi%20/%20Redmi%20Xiaomi%2013%20Pro%20official%20product%20images%20front%20back%20side%20views)
- **Xiaomi 14** — [Find matching product images](https://www.google.com/search?tbm=isch&q=Xiaomi%20/%20Redmi%20Xiaomi%2014%20official%20product%20images%20front%20back%20side%20views)
- **Xiaomi 14 Ultra** — [Find matching product images](https://www.google.com/search?tbm=isch&q=Xiaomi%20/%20Redmi%20Xiaomi%2014%20Ultra%20official%20product%20images%20front%20back%20side%20views)
- **Xiaomi 15** — [Find matching product images](https://www.google.com/search?tbm=isch&q=Xiaomi%20/%20Redmi%20Xiaomi%2015%20official%20product%20images%20front%20back%20side%20views)
- **Redmi Note 13 5G** — [Find matching product images](https://www.google.com/search?tbm=isch&q=Xiaomi%20/%20Redmi%20Redmi%20Note%2013%205G%20official%20product%20images%20front%20back%20side%20views)
- **Redmi Note 13 Pro+ 5G** — [Find matching product images](https://www.google.com/search?tbm=isch&q=Xiaomi%20/%20Redmi%20Redmi%20Note%2013%20Pro%2B%205G%20official%20product%20images%20front%20back%20side%20views)
- **Redmi Note 14 5G** — [Find matching product images](https://www.google.com/search?tbm=isch&q=Xiaomi%20/%20Redmi%20Redmi%20Note%2014%205G%20official%20product%20images%20front%20back%20side%20views)
- **Redmi Note 14 Pro+ 5G** — [Find matching product images](https://www.google.com/search?tbm=isch&q=Xiaomi%20/%20Redmi%20Redmi%20Note%2014%20Pro%2B%205G%20official%20product%20images%20front%20back%20side%20views)
- **Redmi Note 15 5G** — [Find matching product images](https://www.google.com/search?tbm=isch&q=Xiaomi%20/%20Redmi%20Redmi%20Note%2015%205G%20official%20product%20images%20front%20back%20side%20views)
- **Redmi 13 5G** — [Find matching product images](https://www.google.com/search?tbm=isch&q=Xiaomi%20/%20Redmi%20Redmi%2013%205G%20official%20product%20images%20front%20back%20side%20views)
- **Redmi 14C 5G** — [Find matching product images](https://www.google.com/search?tbm=isch&q=Xiaomi%20/%20Redmi%20Redmi%2014C%205G%20official%20product%20images%20front%20back%20side%20views)

### POCO
- **POCO X6 Pro 5G** — [Find matching product images](https://www.google.com/search?tbm=isch&q=POCO%20POCO%20X6%20Pro%205G%20official%20product%20images%20front%20back%20side%20views)
- **POCO X7 5G** — [Find matching product images](https://www.google.com/search?tbm=isch&q=POCO%20POCO%20X7%205G%20official%20product%20images%20front%20back%20side%20views)
- **POCO X7 Pro 5G** — [Find matching product images](https://www.google.com/search?tbm=isch&q=POCO%20POCO%20X7%20Pro%205G%20official%20product%20images%20front%20back%20side%20views)
- **POCO F6 5G** — [Find matching product images](https://www.google.com/search?tbm=isch&q=POCO%20POCO%20F6%205G%20official%20product%20images%20front%20back%20side%20views)
- **POCO F7 5G** — [Find matching product images](https://www.google.com/search?tbm=isch&q=POCO%20POCO%20F7%205G%20official%20product%20images%20front%20back%20side%20views)
- **POCO M6 5G** — [Find matching product images](https://www.google.com/search?tbm=isch&q=POCO%20POCO%20M6%205G%20official%20product%20images%20front%20back%20side%20views)
- **POCO M7 5G** — [Find matching product images](https://www.google.com/search?tbm=isch&q=POCO%20POCO%20M7%205G%20official%20product%20images%20front%20back%20side%20views)

### vivo
- **vivo V30 5G** — [Find matching product images](https://www.google.com/search?tbm=isch&q=vivo%20vivo%20V30%205G%20official%20product%20images%20front%20back%20side%20views)
- **vivo V40 5G** — [Find matching product images](https://www.google.com/search?tbm=isch&q=vivo%20vivo%20V40%205G%20official%20product%20images%20front%20back%20side%20views)
- **vivo V50 5G** — [Find matching product images](https://www.google.com/search?tbm=isch&q=vivo%20vivo%20V50%205G%20official%20product%20images%20front%20back%20side%20views)
- **vivo X100 5G** — [Find matching product images](https://www.google.com/search?tbm=isch&q=vivo%20vivo%20X100%205G%20official%20product%20images%20front%20back%20side%20views)
- **vivo X200 5G** — [Find matching product images](https://www.google.com/search?tbm=isch&q=vivo%20vivo%20X200%205G%20official%20product%20images%20front%20back%20side%20views)
- **vivo T3 5G** — [Find matching product images](https://www.google.com/search?tbm=isch&q=vivo%20vivo%20T3%205G%20official%20product%20images%20front%20back%20side%20views)
- **vivo T4 5G** — [Find matching product images](https://www.google.com/search?tbm=isch&q=vivo%20vivo%20T4%205G%20official%20product%20images%20front%20back%20side%20views)
- **vivo Y200 5G** — [Find matching product images](https://www.google.com/search?tbm=isch&q=vivo%20vivo%20Y200%205G%20official%20product%20images%20front%20back%20side%20views)
- **vivo Y300 5G** — [Find matching product images](https://www.google.com/search?tbm=isch&q=vivo%20vivo%20Y300%205G%20official%20product%20images%20front%20back%20side%20views)

### OPPO
- **OPPO Reno11 5G** — [Find matching product images](https://www.google.com/search?tbm=isch&q=OPPO%20OPPO%20Reno11%205G%20official%20product%20images%20front%20back%20side%20views)
- **OPPO Reno12 5G** — [Find matching product images](https://www.google.com/search?tbm=isch&q=OPPO%20OPPO%20Reno12%205G%20official%20product%20images%20front%20back%20side%20views)
- **OPPO Reno13 5G** — [Find matching product images](https://www.google.com/search?tbm=isch&q=OPPO%20OPPO%20Reno13%205G%20official%20product%20images%20front%20back%20side%20views)
- **OPPO Reno14 5G** — [Find matching product images](https://www.google.com/search?tbm=isch&q=OPPO%20OPPO%20Reno14%205G%20official%20product%20images%20front%20back%20side%20views)
- **OPPO F27 Pro+ 5G** — [Find matching product images](https://www.google.com/search?tbm=isch&q=OPPO%20OPPO%20F27%20Pro%2B%205G%20official%20product%20images%20front%20back%20side%20views)
- **OPPO F29 Pro 5G** — [Find matching product images](https://www.google.com/search?tbm=isch&q=OPPO%20OPPO%20F29%20Pro%205G%20official%20product%20images%20front%20back%20side%20views)
- **OPPO A3 Pro 5G** — [Find matching product images](https://www.google.com/search?tbm=isch&q=OPPO%20OPPO%20A3%20Pro%205G%20official%20product%20images%20front%20back%20side%20views)
- **OPPO A5 Pro 5G** — [Find matching product images](https://www.google.com/search?tbm=isch&q=OPPO%20OPPO%20A5%20Pro%205G%20official%20product%20images%20front%20back%20side%20views)

### realme
- **realme 12 Pro+ 5G** — [Find matching product images](https://www.google.com/search?tbm=isch&q=realme%20realme%2012%20Pro%2B%205G%20official%20product%20images%20front%20back%20side%20views)
- **realme 13 Pro+ 5G** — [Find matching product images](https://www.google.com/search?tbm=isch&q=realme%20realme%2013%20Pro%2B%205G%20official%20product%20images%20front%20back%20side%20views)
- **realme 14 Pro+ 5G** — [Find matching product images](https://www.google.com/search?tbm=isch&q=realme%20realme%2014%20Pro%2B%205G%20official%20product%20images%20front%20back%20side%20views)
- **realme GT 6 5G** — [Find matching product images](https://www.google.com/search?tbm=isch&q=realme%20realme%20GT%206%205G%20official%20product%20images%20front%20back%20side%20views)
- **realme GT 7 Pro 5G** — [Find matching product images](https://www.google.com/search?tbm=isch&q=realme%20realme%20GT%207%20Pro%205G%20official%20product%20images%20front%20back%20side%20views)
- **realme P3 Pro 5G** — [Find matching product images](https://www.google.com/search?tbm=isch&q=realme%20realme%20P3%20Pro%205G%20official%20product%20images%20front%20back%20side%20views)
- **realme P4 5G** — [Find matching product images](https://www.google.com/search?tbm=isch&q=realme%20realme%20P4%205G%20official%20product%20images%20front%20back%20side%20views)

### iQOO
- **iQOO 12 5G** — [Find matching product images](https://www.google.com/search?tbm=isch&q=iQOO%20iQOO%2012%205G%20official%20product%20images%20front%20back%20side%20views)
- **iQOO 13 5G** — [Find matching product images](https://www.google.com/search?tbm=isch&q=iQOO%20iQOO%2013%205G%20official%20product%20images%20front%20back%20side%20views)
- **iQOO Neo9 Pro 5G** — [Find matching product images](https://www.google.com/search?tbm=isch&q=iQOO%20iQOO%20Neo9%20Pro%205G%20official%20product%20images%20front%20back%20side%20views)
- **iQOO Neo10 5G** — [Find matching product images](https://www.google.com/search?tbm=isch&q=iQOO%20iQOO%20Neo10%205G%20official%20product%20images%20front%20back%20side%20views)
- **iQOO Z9 5G** — [Find matching product images](https://www.google.com/search?tbm=isch&q=iQOO%20iQOO%20Z9%205G%20official%20product%20images%20front%20back%20side%20views)
- **iQOO Z10 5G** — [Find matching product images](https://www.google.com/search?tbm=isch&q=iQOO%20iQOO%20Z10%205G%20official%20product%20images%20front%20back%20side%20views)

### Motorola
- **Motorola Edge 50 Pro** — [Find matching product images](https://www.google.com/search?tbm=isch&q=Motorola%20Motorola%20Edge%2050%20Pro%20official%20product%20images%20front%20back%20side%20views)
- **Motorola Edge 50 Fusion** — [Find matching product images](https://www.google.com/search?tbm=isch&q=Motorola%20Motorola%20Edge%2050%20Fusion%20official%20product%20images%20front%20back%20side%20views)
- **Motorola Edge 60 Pro** — [Find matching product images](https://www.google.com/search?tbm=isch&q=Motorola%20Motorola%20Edge%2060%20Pro%20official%20product%20images%20front%20back%20side%20views)
- **Motorola Edge 60 Fusion** — [Find matching product images](https://www.google.com/search?tbm=isch&q=Motorola%20Motorola%20Edge%2060%20Fusion%20official%20product%20images%20front%20back%20side%20views)
- **Moto G85 5G** — [Find matching product images](https://www.google.com/search?tbm=isch&q=Motorola%20Moto%20G85%205G%20official%20product%20images%20front%20back%20side%20views)
- **Moto G86 5G** — [Find matching product images](https://www.google.com/search?tbm=isch&q=Motorola%20Moto%20G86%205G%20official%20product%20images%20front%20back%20side%20views)
- **Motorola Razr 50 Ultra** — [Find matching product images](https://www.google.com/search?tbm=isch&q=Motorola%20Motorola%20Razr%2050%20Ultra%20official%20product%20images%20front%20back%20side%20views)
- **Motorola Razr 60 Ultra** — [Find matching product images](https://www.google.com/search?tbm=isch&q=Motorola%20Motorola%20Razr%2060%20Ultra%20official%20product%20images%20front%20back%20side%20views)

### Nothing
- **Nothing Phone (2)** — [Find matching product images](https://www.google.com/search?tbm=isch&q=Nothing%20Nothing%20Phone%20%282%29%20official%20product%20images%20front%20back%20side%20views)
- **Nothing Phone (2a)** — [Find matching product images](https://www.google.com/search?tbm=isch&q=Nothing%20Nothing%20Phone%20%282a%29%20official%20product%20images%20front%20back%20side%20views)
- **Nothing Phone (3)** — [Find matching product images](https://www.google.com/search?tbm=isch&q=Nothing%20Nothing%20Phone%20%283%29%20official%20product%20images%20front%20back%20side%20views)
- **Nothing Phone (3a)** — [Find matching product images](https://www.google.com/search?tbm=isch&q=Nothing%20Nothing%20Phone%20%283a%29%20official%20product%20images%20front%20back%20side%20views)
- **Nothing Phone (3a) Pro** — [Find matching product images](https://www.google.com/search?tbm=isch&q=Nothing%20Nothing%20Phone%20%283a%29%20Pro%20official%20product%20images%20front%20back%20side%20views)

### Google Pixel
- **Google Pixel 8** — [Find matching product images](https://www.google.com/search?tbm=isch&q=Google%20Pixel%20Google%20Pixel%208%20official%20product%20images%20front%20back%20side%20views)
- **Google Pixel 8 Pro** — [Find matching product images](https://www.google.com/search?tbm=isch&q=Google%20Pixel%20Google%20Pixel%208%20Pro%20official%20product%20images%20front%20back%20side%20views)
- **Google Pixel 9** — [Find matching product images](https://www.google.com/search?tbm=isch&q=Google%20Pixel%20Google%20Pixel%209%20official%20product%20images%20front%20back%20side%20views)
- **Google Pixel 9 Pro** — [Find matching product images](https://www.google.com/search?tbm=isch&q=Google%20Pixel%20Google%20Pixel%209%20Pro%20official%20product%20images%20front%20back%20side%20views)
- **Google Pixel 9 Pro XL** — [Find matching product images](https://www.google.com/search?tbm=isch&q=Google%20Pixel%20Google%20Pixel%209%20Pro%20XL%20official%20product%20images%20front%20back%20side%20views)
- **Google Pixel 10** — [Find matching product images](https://www.google.com/search?tbm=isch&q=Google%20Pixel%20Google%20Pixel%2010%20official%20product%20images%20front%20back%20side%20views)
- **Google Pixel 10 Pro** — [Find matching product images](https://www.google.com/search?tbm=isch&q=Google%20Pixel%20Google%20Pixel%2010%20Pro%20official%20product%20images%20front%20back%20side%20views)
- **Google Pixel 10 Pro XL** — [Find matching product images](https://www.google.com/search?tbm=isch&q=Google%20Pixel%20Google%20Pixel%2010%20Pro%20XL%20official%20product%20images%20front%20back%20side%20views)

## Useful discovery sources
- [Apple official iPhone page](https://www.apple.com/iphone/)
- [Samsung India smartphones](https://www.samsung.com/in/smartphones/)
- [OnePlus India phones](https://www.oneplus.in/)
- [Xiaomi India phones](https://www.mi.com/in/)
- [POCO India](https://www.po.co/in/)
- [vivo India phones](https://www.vivo.com/in/products)
- [OPPO India phones](https://www.oppo.com/in/smartphones/)
- [realme India phones](https://www.realme.com/in/)
- [iQOO India phones](https://www.iqoo.com/in/)
- [Motorola India phones](https://www.motorola.in/)
- [Nothing phones](https://in.nothing.tech/)
- [Google Pixel phones](https://store.google.com/category/phones)
- [Reliance Digital mobile catalogue](https://www.reliancedigital.in/collection/mobiles)
- [Flipkart mobile phones catalogue](https://www.flipkart.com/mobile-phones-store)
- [vivo/iQOO product-family reference](https://asia-exstatic-vivofs.vivo.com/PSee2l50xoirPK7y/1786609670398/resource/vivo_Sustainability_Report_2025.pdf)

## Artcrafts import / generation instruction
Use this catalogue as the approved model-name list. For every model, discover image assets from the permitted sources above. Build a per-model image gallery with the available verified views. Keep each asset attached to the exact model record; never use one generic phone image for multiple products. If a direct image URL is blocked or temporary, save an authorised asset into project storage and reference its stable local asset path. Do not rely on hotlinking retailer image URLs.

## Important limitation
This is a curated starter catalogue, not a complete global phone database. Product availability, naming and colour variants differ by country and can change. Confirm each exact India-market SKU before publishing it in GetSetMobiles. Add newly verified models to this file using the same record structure.

## Reference notes
- Retailer catalogues are useful for discovering current India-market model names, but their product photos are not automatically licensed for reuse.
- Manufacturer pages are the preferred source for accurate model appearance and official colours.
- Never represent generated renders as genuine manufacturer photography.
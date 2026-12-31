# Product photos

Photos appear in the online shop, at the till and in the customer app. A product without a photo keeps its drawing. Only administrators can add, arrange or remove photos.

## One product

**Workspace > Products**, then press the picture beside the product. Add up to 6 photos (JPG, PNG or WebP). The first is the main photo; press **Make main** or the arrows to change the order. Removing a photo asks first and cannot be undone. Changes are saved at once. After adding a new product this screen opens by itself.

## Many products

Press **Add many photos** and choose up to 200 pictures. The file name says which product each belongs to:

- the product name, `26kg LG Brand.jpg` (capitals, dashes and underscores do not matter)
- the SKU or product number, `TLY-7.jpg` or `PRD-000012.jpg`
- a second photo has a number at the end, `26kg LG Brand-2.jpg`

A photo that matches no product, or a name that two products share, waits until a person chooses the product. **Only without a photo** lists the products still missing one.

## Storage

The server saves each photo in two sizes as WebP, at most 1200 and 420 pixels, and turns it upright. The original file, with the place and phone details a camera adds, is not kept. Photos are in the `product_images` table (migration 0045), so the database backup includes them.

// The one character for now (from the UGC lab's "Yelli girl" sheet). Her face never gets redrawn.
import { fileURLToPath } from 'node:url';

export const YELLI = {
  file: fileURLToPath(new URL('./yelli-girl.jpg', import.meta.url)),
  description: 'Adult woman, long straight black hair with a middle parting, warm medium skin with real texture, dark full brows, brown eyes. Cream cotton shirt, open collar, sleeves rolled to the forearm; olive wide high-waist trousers with a fabric belt; black flats. Her own small silver triangle earrings are part of her look and are not the product. Resting face: calm, soft closed mouth, a hint of a smile.',
};

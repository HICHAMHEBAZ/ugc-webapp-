// The video types a shop can pick: who is in the picture (none | hands | person), the usual place and camera, and for
// the user a photo checklist (needs) and a take checklist (checks). What is done with the product is never said here:
// that is on its usage card (usage.mjs).
// stays: what a Pro brief of this type has to keep showing, whatever its story.
// Every video is spoken: on camera by a person, otherwise by a voice off camera.
/** Who may be seen, by the type's `who`. Told to the Pro writers. */
export const SEEN = {
  person: 'A person is in the picture and talks to the phone.',
  hands: 'Only hands and the product are seen, never a face or a whole person. The voice comes from off camera.',
  none: 'No person and no hands are ever seen, only the product and what happens around it. The voice comes from off camera.',
};

export const TYPES = {
  hands_only: {
    label: 'Hands-only demo',
    bestFor: 'any small product you can hold: tools, stationery, cosmetics, crafts',
    stays: 'A small product in two hands on a surface, doing the one thing it is for.',
    needs: ['front photo of the product', 'one photo showing it in a hand or next to a coin, for size'],
    who: 'hands',
    seconds: 10,
    spoken: true,
    defaults: { camera: 'phone held by the person filming, 35 cm above a table', setting: 'a wooden kitchen table', sfx: 'the product touching wood, fingers on the material', hands: "one woman's two hands, short natural nails, no rings" },
    checks: ['label readable and unchanged', 'exactly two hands', 'the action finishes on screen', 'size looks right against the hands'],
  },

  clothing_tryon: {
    label: 'Clothing try-on showcase',
    bestFor: 'dresses, abayas, kaftans, shirts, jackets, knitwear',
    stays: 'The garment worn by the person: front, back or fabric. The garment is the subject of every shot.',
    needs: ['garment front, flat or on a hanger', 'garment BACK', 'close photo of the fabric'],
    who: 'person',
    seconds: 10,
    spoken: true,
    defaults: { camera: 'phone on a tripod at 110 cm height, 220 cm from the person, picture locked', setting: 'a bedroom with a full-length mirror and an open wardrobe', person: 'a woman in her twenties, average build, dark hair tied back', wears: 'the product garment, with plain neutral shoes', sfx: 'fabric moving', micDistance: '2 m' },
    checks: ['cut, length and print match both photos', 'back matches the back photo', 'no extra buttons, seams or pockets', 'face stays the same all the way through'],
  },

  jewelry: {
    label: 'Jewellery close-up',
    bestFor: 'rings, necklaces, bracelets, earrings',
    stays: 'The piece worn on the body and seen close. It stays the subject of every shot.',
    needs: ['sharp front photo on a plain background', 'photo of it worn, or next to a ruler', 'clasp or back detail'],
    who: 'person',
    seconds: 8,
    spoken: true,
    defaults: { placement: 'where it is normally worn', camera: 'phone on a tripod, main camera, 25 cm from the jewellery, picture locked', setting: 'a dressing table', person: 'a woman in her thirties, natural makeup', wears: 'a plain dark top that contrasts with the metal', sfx: 'a very small metallic touch, cloth', micDistance: '25 cm' },
    checks: ['stone and link count match the photo', 'metal colour does not drift', 'size on the body matches the photo', 'no invented clasp or second chain'],
  },

  unboxing: {
    label: 'Unboxing',
    bestFor: 'anything the shop ships in its own packaging',
    stays: 'The shop\'s own package is opened by hands and the product comes out of it.',
    needs: ['photo of the closed package', 'photo of the open package with the product inside', 'front photo of the product'],
    who: 'hands',
    seconds: 10,
    spoken: true,
    defaults: { camera: 'phone held by the person filming, 40 cm above a bed', setting: 'a made bed with a plain cover', sfx: 'cardboard, tissue paper, the product lifting out', hands: "one person's two hands, natural nails", packaging: 'a plain closed box with its lid on' },
    checks: ['packaging matches the shop photo', 'product is not visible before the lid lifts', 'nothing extra inside the box'],
  },

  beauty_apply: {
    label: 'Beauty and care in use',
    bestFor: 'creams, oils, serums, lipstick, argan and hair products',
    stays: 'A person uses the product the normal way, where this product is really used, with the product in view.',
    needs: ['front photo of the bottle or tube', 'photo of the texture', 'where and how it is used'],
    who: 'person',
    seconds: 10,
    spoken: true,
    defaults: { camera: 'phone front camera held in the left hand at arm\'s length, 45 cm', setting: 'a bathroom with a shelf and towels', person: 'a woman in her twenties, visible pores and small skin marks', wears: 'a plain towel-cotton top', sfx: 'the cap, a soft skin sound', micDistance: '45 cm' },
    checks: ['label unchanged', 'skin and hair not altered', 'used where it really goes', 'right hand only does the work; left holds the phone'],
  },

  food_taste: {
    label: 'Food and drink',
    bestFor: 'pastries, honey, amlou, spices, juices, coffee, homemade goods',
    stays: 'The pack and the real food, prepared or tasted at a table.',
    needs: ['photo of the pack', 'photo of the food out of the pack', 'true ingredient list'],
    who: 'person',
    seconds: 10,
    spoken: true,
    defaults: { camera: 'phone on a tripod at table height, 60 cm from the person, picture locked', setting: 'a kitchen table with bread and a glass of tea', person: 'a man in his thirties, short beard', wears: 'a plain sweater, waist below the table edge', sfx: 'the jar lid, the spoon, one crisp bite', micDistance: '60 cm' },
    checks: ['pack label unchanged', 'texture matches the photo', 'no liquid through or behind the pack', 'no claim the shop did not write, in picture or voice'],
  },

  talking_creator: {
    label: 'Talking creator with product',
    bestFor: 'explaining one reason to buy; offers; how to order',
    stays: 'A person talks to the phone with the product in hand or beside them.',
    needs: ['front photo of the product', 'one true fact from the shop', 'the price if it is to be said', 'language and dialect'],
    who: 'person',
    seconds: 10,
    spoken: true,
    defaults: { camera: 'phone on a tripod, 60 cm from the person, picture locked', setting: 'the shop counter with shelves behind', person: 'a woman in her twenties, quick expressive eyebrows', wears: 'an everyday top', line: 'Look at this. I want to show you one thing.', language: 'English, casual, conversational volume', sfx: 'room tone, cloth', micDistance: '45 cm' },
    checks: ['words exactly as approved', 'lips in time', 'a short silence at each end, talking all the way between', 'no invented claim or price'],
  },

  home_demo: {
    label: 'Problem then solution',
    bestFor: 'kitchen tools, cleaning items, organisers, small gadgets',
    stays: 'A small everyday problem, then hands using the product on it.',
    needs: ['front photo of the product', 'photo of it in use', 'the one annoyance it removes'],
    who: 'hands',
    seconds: 10,
    spoken: true,
    defaults: { camera: 'phone held by the person filming, 45 cm from the work surface', setting: 'a used kitchen counter', hands: "one person's two hands", problem: 'a tangle of loose cables on the counter', sfx: 'the real sounds of the mess and of the product working' },
    checks: ['same framing and light before and after', 'the product does the work, nothing else changes', 'no capability the real product lacks'],
  },

  bags_shoes: {
    label: 'Bags, shoes and accessories',
    bestFor: 'handbags, backpacks, shoes, belts, sunglasses, watches',
    stays: 'The item worn or carried the normal way, with a touch on its strap, clasp or material.',
    needs: ['front, side and back or sole photos', 'inside photo for bags', 'real dimensions'],
    who: 'person',
    seconds: 10,
    spoken: true,
    defaults: { placement: 'the normal way for this item', camera: 'phone on a tripod at 90 cm height, 180 cm from the person, picture locked', setting: 'an apartment entrance with a coat hook and a mirror', person: 'a person in their twenties', wears: 'plain jeans and a plain top', sfx: 'the material creaking softly, a zip or strap touch', micDistance: '1.5 m' },
    checks: ['size against the body matches the dimensions', 'hardware, stitching and logo unchanged', 'both feet and the ground stay consistent'],
  },

  asmr_hero: {
    label: 'Product and sound (no people)',
    bestFor: 'candles, soaps, chocolate, ceramics, anything with a nice texture or sound',
    stays: 'The product alone on a surface, with close sounds and one small natural event around it.',
    needs: ['front photo of the product', 'close photo of its surface'],
    who: 'none',
    seconds: 8,
    spoken: true,
    defaults: { camera: 'phone on a tripod, main camera, 20 cm from the product, picture locked', setting: 'a stone slab', event: 'a few drops of water land beside it and one runs across the stone', sfx: 'close, detailed: each touch and drop', micDistance: '10 cm' },
    checks: ['pack shape and cap unchanged', 'label readable', 'nothing passes through the product', 'sound matches each contact'],
  },
};

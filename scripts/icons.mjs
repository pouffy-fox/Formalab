// Génère les icônes PNG de la PWA à partir des SVG (nécessite sharp, en devDependency).
import sharp from 'sharp';
const dir = new URL('../public/icons/', import.meta.url);
await sharp(new URL('icon.svg', dir).pathname).resize(192, 192).png().toFile(new URL('icon-192.png', dir).pathname);
await sharp(new URL('icon.svg', dir).pathname).resize(512, 512).png().toFile(new URL('icon-512.png', dir).pathname);
await sharp(new URL('icon-maskable.svg', dir).pathname).resize(512, 512).png().toFile(new URL('icon-maskable-512.png', dir).pathname);
console.log('Icônes générées.');

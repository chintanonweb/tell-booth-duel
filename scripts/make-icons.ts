/**
 * Generates the PWA PNG icons from our original SVG mark using headless Chromium.
 * Run: npx tsx scripts/make-icons.ts   (after `npx playwright install chromium`)
 */
import { chromium } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const svg = readFileSync(resolve('public/icons/icon.svg'), 'utf8');
const browser = await chromium.launch();

async function shoot(size: number, file: string, maskable = false): Promise<void> {
  const page = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 });
  const inner = maskable ? Math.round(size * 0.72) : size;
  const pad = Math.round((size - inner) / 2);
  const radius = maskable ? 0 : Math.round(size * 0.22);
  const left = `${pad}px`;
  const top = `${pad}px`;
  const width = `${inner}px`;
  const height = `${inner}px`;
  const corner = `${radius}px`;
  const html = [
    '<!doctype html><html lang="en"><body style="margin:0;background:#060916;overflow:hidden">',
    `<div style="position:absolute;left:${left};top:${top};width:${width};height:${height};border-radius:${corner};overflow:hidden">`,
    svg.replace('<svg ', '<svg width="100%" height="100%" '),
    '</div></body></html>',
  ].join('');
  await page.setContent(html, { waitUntil: 'load' });
  await page.screenshot({ path: file, omitBackground: false });
  await page.close();
}

await shoot(192, 'public/icons/icon-192.png');
await shoot(512, 'public/icons/icon-512.png');
await shoot(512, 'public/icons/icon-maskable-512.png', true);
await browser.close();
console.log('icons written');

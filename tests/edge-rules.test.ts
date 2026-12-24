import { test } from 'node:test'
import assert from 'node:assert/strict'
import { CRAWLER_UA, LINK_PREVIEW_UA } from '../lib/edge-rules'

// Next.js anchors `has` values at both ends.
const matches = (pattern: string, ua: string) => new RegExp(`^${pattern}$`).test(ua)

test('crawlers seen in the traffic log are recognised', () => {
  for (const ua of [
    'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; Amazonbot/0.1; +https://developer.amazon.com/support/amazonbot) Chrome/119.0.6045.214 Safari/537.36',
    'Mozilla/5.0 (Linux; Android 7.0;) AppleWebKit/537.36 (HTML, like Gecko) Mobile Safari/537.36 (compatible; PetalBot;+https://webmaster.petalsearch.com/site/petalbot)',
    'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm) Chrome/116.0.1938.76 Safari/537.36',
    'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
    'meta-externalagent/1.1 (+https://developers.facebook.com/docs/sharing/webmasters/crawler)',
  ]) {
    assert.ok(matches(CRAWLER_UA, ua), ua)
    assert.ok(!matches(LINK_PREVIEW_UA, ua), ua)
  }
})

test('people and link previews are not turned away', () => {
  for (const ua of [
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    'Mozilla/5.0 (Linux; Android 13; CUBOT KINGKONG 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
  ]) assert.ok(!matches(CRAWLER_UA, ua), ua)
  for (const ua of ['Twitterbot/1.0', 'Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)', 'facebookexternalhit/1.1'])
    assert.ok(matches(LINK_PREVIEW_UA, ua), ua)
})

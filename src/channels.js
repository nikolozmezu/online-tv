// Keep the public channel pages here. MarTV manages its own media URLs.
export const channels = [
  {
    id: 'imedi', name: 'იმედი', magti: 4,
    stream: 'https://tv.cdn.xsg.ge/imedihd', archive: true,
    source: 'https://www.imedi.ge/live',
  },
  {
    id: 'rustavi2', name: 'რუსთავი 2', magti: 1, mar: 4,
    source: 'https://tv.mar.tv/4',
  },
  {
    id: 'gds', name: 'GDS', magti: 144, mar: 13,
    source: 'https://tv.mar.tv/13',
  },
  {
    id: 'tvpirveli', name: 'TV პირველი', magti: 207, mar: 8,
    source: 'https://tv.mar.tv/8',
  },
  {
    id: '1tv', name: 'პირველი არხი', magti: 3, mar: 1,
    stream: 'https://tv.cdn.xsg.ge/gpb-1tv', archive: true,
    source: 'https://1tv.ge/tv-radio/arkhebi/pirveli-arkhi/',
  },
  {
    id: 'formula', name: 'ფორმულა', magti: 63000, mar: 26,
    source: 'https://formulanews.ge/Live',
  },
  {
    id: 'palitra', name: 'პალიტრა ნიუსი', magti: 87, mar: 30,
    stream: 'https://live.palitranews.ge/hls/palitratv', archive: false,
    source: 'https://palitranews.ge/',
  },
  {
    id: 'bmg', name: 'BMG', magti: 70353, mar: 10,
    stream: 'https://tv.nucast.tv/lb/ge/bmg', archive: true,
    source: 'https://tv.mar.tv/10',
  },
];

export const guidePage = 'https://www.magticom.ge/ka/tv/tv-services/tv-guide';

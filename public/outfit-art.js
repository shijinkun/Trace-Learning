// 图稿共享 240 × 240 坐标。只为当前佩戴的那一件生成 SVG，输入的 ID 不进入标记。
const paints = {
  gold: ['#fff9c8', '#ffd46f', '#f29443'],
  cream: ['#fffffe', '#fff2d9', '#eeb88b'],
  red: ['#ffaf9a', '#fc5968', '#b9295f'],
  rose: ['#fff0ec', '#ffadcd', '#e269a1'],
  mint: ['#caffec', '#63dfc1', '#209caa'],
  leaf: ['#e4ff92', '#91db76', '#3b9f75'],
  ice: ['#fff', '#e5f3ff', '#9ab9ed'],
  aqua: ['#acffff', '#4bcef5', '#3371d4'],
  blue: ['#93b8ff', '#536dd5', '#38377e'],
  iris: ['#efdcff', '#b688fb', '#784cc5'],
  night: ['#636894', '#363763', '#161936'],
  cocoa: ['#eeb880', '#ac644c', '#672f49'],
};

const ink = '#485380';
const amber = '#b26e40';
const white = '#fff';
const paint = color => Object.hasOwn(paints, color) ? 'url(#wear-' + color + ')' : color;
const style = (fill, stroke, width) =>
  'fill="' + paint(fill) + '" stroke="' + paint(stroke) + '" stroke-width="' + width + '"';
const path = (d, fill, stroke = ink, width = 1.8) =>
  '<path d="' + d + '" ' + style(fill, stroke, width) + '/>';
const line = (d, stroke = white, width = 2.4) => path(d, 'none', stroke, width);
const circle = (x, y, r, fill = white, stroke = 'none', width = 1.6) =>
  '<circle cx="' + x + '" cy="' + y + '" r="' + r + '" ' + style(fill, stroke, width) + '/>';
const oval = (x, y, rx, ry, fill, stroke = ink, width = 1.8) =>
  '<ellipse cx="' + x + '" cy="' + y + '" rx="' + rx + '" ry="' + ry + '" ' + style(fill, stroke, width) + '/>';
const rect = (x, y, w, h, r, fill, stroke = ink, width = 1.8) =>
  '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="' + r + '" ' + style(fill, stroke, width) + '/>';
const join = parts => parts.flat(Infinity).join('');
const at = (x, y, parts, angle = 0, scale = 1) =>
  '<g transform="translate(' + x + ' ' + y + ') rotate(' + angle + ') scale(' + scale + ')">' + join(parts) + '</g>';
const pair = parts => [parts, '<g transform="translate(240 0) scale(-1 1)">' + join(parts) + '</g>'];
const repeat = (count, draw) => Array.from({ length: count }, (_, i) => draw(i));
const gem = (x, y, size, color = 'gold', rim = amber) => [
  circle(x, y, size, color, rim), circle(x - size * .3, y - size * .36, size * .31)
];
const gleam = (x, y, r = 1, color = white) =>
  at(x, y, [path('M0-8Q1-1 7 0Q1 1 0 8Q-1 1-7 0Q-1-1 0-8Z', color, 'none')], 0, r);
const star = (x, y, scale = 1, fill = 'gold', edge = amber, angle = 0) =>
  at(x, y, [path('M-3-10Q0-19 3-10L5-6 12-5Q16-4 12 0L8 4 9 11Q9 15 5 13L0 10-5 13Q-9 15-9 11L-8 4-12 0Q-16-4-12-5L-5-6Z', fill, edge, 1.6)], angle, scale);
const daisy = (x, y, size, color = 'cream') => at(x, y, [
  path('M-9-11C-10-28 10-28 9-11C25-18 31 2 14 5C28 17 10 31 0 15C-10 31-28 17-14 5C-31 2-25-18-9-11Z', color, '#c17b69'),
  gem(0, 0, 8, 'gold'),
], 12, size);
const maskRim = 'M120 115L110 124H76Q62 124 62 111V103Q62 91 74 91H166Q178 91 178 103V111Q178 124 164 124H130Z';

const designs = {
  // 春野来信
  hat: () => at(120, 36, [
    oval(0, 6, 49, 11, 'gold', amber),
    path('M-30 4L-24-15Q-23-23-12-24H12Q23-23 24-15L30 4Q0 14-30 4Z', 'cream', amber),
    path('M-27-4Q0 4 27-4L30 4Q0 14-30 4Z', 'blue', 'none'),
    line('M-18-13Q-17-18-9-18', white, 3.5), gleam(14, 2, .77, '#fff3ad'),
  ], -9),

  flower: () => at(166, 60, [
    path('M1 11Q27 26 26 1Q9-1 1 11', 'mint', '#499d97'),
    daisy(0, 0, 1.03)
  ], 10),

  sprout: () => [
    line('M120 43Q123 30 112 18', '#337861', 5),
    path('M120 30Q123 6 153 10Q149 33 120 30Z', 'leaf', '#338b67'),
    path('M117 28Q92 37 83 14Q108 8 117 28Z', 'mint', '#338b67'),
    line('M96 18Q102 18 107 21M128 24L142 16', '#ecffcd'),
    gem(148, 27, 6.8, 'aqua', '#4ca0aa'),
  ],

  cherries: () => at(171, 53, [
    line('M-14 12Q-2-2-1-24Q16-13 13 7', '#486b56', 3.6),
    path('M-1-23Q-19-32-25-13Q-10-10-1-23Z', 'leaf', '#467e64'),
    gem(-12, 13, 13, 'red', '#9d3755'), gem(13, 7, 12, 'red', '#9d3755'),
    line('M3-21L0-25', amber, 4),
  ], 13),

  kerchief: () => [
    path('M60 154Q120 172 180 154L124 199Q120 202 116 199Z', 'red', '#a2385a'),
    path('M60 154Q120 179 180 154L171 169Q120 187 69 169Z', 'rose', '#b9526c'),
    line('M97 179L120 195 143 179', '#fff1ce', 2),
    circle(120, 185, 3), circle(110, 181, 2), circle(130, 181, 2),
  ],

  mushroom: () => [
    rect(97, 28, 46, 24, 10, 'cream', amber),
    path('M75 40C76 21 98 8 120 8S164 21 165 40Q164 50 144 44Q120 38 96 44Q76 50 75 40Z', 'red', '#b14a68'),
    oval(98, 31, 8, 6, '#fff9df', 'none'), circle(121, 19, 8, '#fff9df'), circle(145, 32, 6, '#fff9df'),
    line('M83 35Q85 28 91 24', '#ffd5d5'),
  ],

  butterfly: () => at(69, 55, [
    path('M0 3C-8-25-40-31-30-2Q-28 7-15 6C-33 14-8 36 0 3Z', 'iris', ink),
    path('M0 3C8-25 40-31 30-2Q28 7 15 6C33 14 8 36 0 3Z', 'aqua', ink),
    line('M-2-5Q-4-14-10-16M2-5Q4-14 10-16', ink, 2),
    oval(0, 1, 4, 11, 'gold', ink), gleam(-20, -7), gleam(20, -7),
    gem(-12, 12, 3.4, 'ice', '#9284ce'), gem(12, 12, 3.4, 'ice', '#828dcc'),
  ], -27),

  bee: () => at(121, 33, [
    oval(-12, -10, 12, 14, 'ice', '#658dc4'), oval(12, -10, 12, 14, 'ice', '#658dc4'),
    path('M19 4L35 11 18 15Z', 'night'),
    oval(0, 8, 27, 17, 'gold', '#744759'),
    line('M2-6Q9 8 2 22M15-3Q21 7 15 19', '#593946', 5),
    circle(-17, 5, 3, '#4a2b4a'), circle(-15, 12, 3, '#ff8490'),
    line('M-11-4L-20-15', '#67374a'), gem(-21, -16, 3.3), gleam(39, -9),
  ], -9),

  sunflower: () => [
    line('M59 70Q118-1 181 70', '#409665', 9),
    pair([path('M68 68Q47 70 44 49Q63 45 68 68M89 51Q72 47 78 28Q92 32 89 51', 'leaf', '#47885a')]),
    daisy(76, 60, .65), daisy(164, 60, .65),
    ...repeat(10, i => at(120, 42, [oval(0, -17, 7, 13, 'gold', '#d8813d', 1.3)], 36 * i)),
    gem(120, 42, 13.4, 'cocoa', '#8f4d36'), circle(124, 46, 1.6, '#ffd884'),
  ],

  forest: () => [
    pair([
      path('M92 55Q76 47 64 34Q48 37 40 24Q37 15 47 21Q52 25 59 24Q52 5 61 8Q65 9 69 25L77 34Q72 13 83 15Q85 17 86 31L99 50Z', 'gold', '#aa6c41'),
      path('M73 68Q48 77 45 53Q60 49 73 68M94 50Q87 31 101 27Q107 38 94 50', 'leaf', '#398267'),
      line('M66 59L111 44', '#50875d', 6),
      daisy(77, 57, .7, 'rose'), gem(98, 46, 6, 'ice', amber),
    ]),
    daisy(120, 39, .88), path('M120 57Q135 73 120 77Q105 73 120 57', 'mint', amber),
    gleam(119, 69, .55),
  ],


  // 深海寻宝
  shell: () => at(166, 58, [
    path('M-8 18Q-37-1-24-13Q-21-18-15-16Q-10-25 0-20Q10-25 15-16Q21-18 24-13Q37-1 8 18Z', 'rose', '#ae6998'),
    line('M-17-11L-5 10M0-15V8M17-11L5 10', '#fff5f3', 3),
    gem(0, 12, 11, 'ice', '#af85bd'), gleam(25, -15, 1.15, '#fff3a2'),
  ], 28),

  sailor: () => [
    path('M62 153Q120 184 178 153L162 187L120 179L78 187Z', 'blue'),
    line('M71 163L80 181 120 174 160 181 169 163'),
    path('M120 175L95 199 113 195 120 183 132 202 146 198Z', 'red', '#9c4058'),
    rect(111, 168, 18, 16, 5, 'gold', amber),
  ],

  starfish: () => at(71, 56, [
    path('M-7-10C-3-35 5-35 8-10C36-13 34-2 13 6C25 30 14 29 0 15C-20 33-24 24-13 6C-38-4-31-14-7-10Z', 'red', '#b84376'),
    ...repeat(5, i => at(0, 0, [circle(0, -13, 2.3, '#ffeab8'), circle(0, -7, 1.7)], i * 72)),
    gem(0, 0, 5, 'rose', '#bc5279'),
  ], -16),

  snorkel: () => [
    line('M183 112Q209 118 208 95V60H215', ink, 14),
    line('M183 112Q209 118 208 95V60H215', '#ffb350', 10),
    rect(203, 46, 14, 17, 4, 'red'),
    pair([rect(48, 102, 20, 15, 4, 'gold')]),
    line(maskRim, ink, 8), line(maskRim, '#41dae5', 4.5),
    line('M70 107l8-8M134 110l11-11', white, 3),
  ],

  float: () => [
    path('M49 155Q120 192 191 155C217 200 25 200 49 155Z', 'ice', ink),
    line('M49 156C29 198 211 198 191 156', ink, 20),
    line('M49 156C29 198 211 198 191 156', '#fefbff', 16),
    pair([line('M54 171Q60 176 71 179M96 186L103 187', '#fc5669', 16)]),
    line('M70 177Q116 192 170 177', '#ffffff', 2),
  ],

  captain: () => at(120, 31, [
    path('M-42 5Q-62-13-29-18Q0-28 29-18Q62-13 42 5L33 14H-33Z', 'ice'),
    path('M-37 8Q0 1 37 8Q36 32 0 31T-37 8', 'night'),
    line('M-32 12Q0 20 32 12', '#ffd375', 3),
    circle(0, 0, 14, 'blue'), line('M0-7V9M-6-3H6M-9 3Q0 15 9 3', '#fff1ad', 2.4),
    circle(0, -7, 2.5, 'none', '#fff1ad'),
  ], 4),

  jelly: () => [
    ...repeat(5, i => line('M'+(82+i*19)+' 42q9 9 0 16t2 14', i%2 ? '#aa82eb' : '#72caec', 5)),
    path('M70 46C73-4 167-4 170 46Q165 58 150 48Q140 58 130 48Q120 58 110 48Q100 58 90 48Q75 58 70 46Z', 'iris', '#5862ba'),
    line('M84 34Q89 23 103 20', '#fff', 4), circle(113, 17, 2.4),
    gem(160, 27, 6, 'aqua', '#7a8acc'), gem(177, 20, 4, 'ice', '#9f8bee'),
    pair([circle(108, 39, 3.4, '#483970')]), line('M117 42q3 4 6 0', '#483970', 2),
  ],

  crab: () => [
    pair([
      line('M98 50Q74 63 67 42', '#b7404c', 8),
      path('M68 49Q43 48 43 24Q44 14 61 29Q58 7 71 12Q93 32 68 49Z', 'red', '#993c59'),
      line('M71 21Q78 32 74 37'),
      gem(105, 28, 7, 'cream', '#91344d'), circle(106, 28, 3, '#52314a'),
    ]),
    oval(120, 46, 32, 16, 'red', '#a83750'), line('M111 45Q120 55 129 45', '#703546', 2.5),
    pair([circle(100, 44, 4, '#ffb8a6')]),
  ],

  whale: () => at(119, 45, [
    path('M-4-14Q-18-37-27-29Q-33-21-22-21Q-16-25-4-14M-4-14Q2-40 15-36Q23-31 16-25Q7-31-4-14', 'aqua', '#4b9dcf'),
    path('M27-2Q31-25 46-22Q50-13 39-9Q57-14 55-3Q50 7 27 7Z', 'mint'),
    path('M-44 0C-41-25-6-29 14-11Q24-2 39-6Q30 24-21 18Q-47 17-44 0Z', 'aqua'),
    path('M-42 7Q-8 14 29 3Q11 20-22 17Q-37 15-42 7', 'ice', 'none'),
    circle(-26, -3, 3.9, '#2c3f71'), circle(-27,-4,1.4), oval(-10, 6, 8, 5, 'blue'),
    line('M-17-15L-9-16'),
  ]),

  mermaid: () => [
    pair([
      path('M60 119Q21 111 19 70Q31 68 44 77L41 48Q79 64 60 119Z', 'mint', '#3377a9'),
      line('M29 81Q52 96 59 114M48 65L57 98', '#e9ffec', 2.6),
      path('M60 113Q42 131 59 135Q76 132 60 113Z', 'aqua', amber),
      gem(60, 110, 7), gem(67, 90, 6, 'ice'), gem(77, 76, 5, 'ice'),
      line('M64 97Q91 76 120 45', '#feb645', 4), gem(93, 68, 6.2, 'ice'),
    ]),
    path('M120 23L142 50 120 73 98 50Z', 'gold', amber),
    path('M120 30L135 50 120 65 105 50Z', 'aqua', '#5767bd'), gleam(116, 46, .95),
  ],


  // 星际漫游
  moon: () => at(169, 49, [
    line('M16 4L20 32', amber, 2),
    path('M8-24C-36-32-32 31 8 23Q20 20 25 6C-3 20-15-11 8-24Z', 'gold', amber),
    gleam(13, -9, 1.18, '#ffe699'), gem(20, 32, 6, 'iris', '#9653ad'),
    line('M-12-10Q-17-4-14 5', white, 3),
  ]),

  starshade: () => [
    line('M53 105L66 109M110 110Q120 104 130 110M174 109L187 105', '#804d91', 5),
    pair([
      star(87, 110, 2.04, '#51388dc4', '#c55799', -8),
      line('M68 105L78 104 83 94', '#fff2bd', 2.2), gleam(98, 108, .86),
    ]),
  ],

  antenna: () => [
    pair([
      path('M42 110Q39 69 48 43', 'none', ink, 5),
      rect(32, 88, 27, 42, 13, 'blue'), rect(28, 94, 16, 30, 7, 'mint'),
      line('M35 101V114', '#cefff9', 2.3), gem(48, 40, 11, 'red', ink),
      line('M25 39Q25 24 38 18M16 38Q16 21 31 11', '#4c88d8', 3),
    ])
  ],

  rocket: () => at(163, 53, [
    path('M-7 13Q-15 26 0 39Q15 26 7 13', 'red', amber),
    path('M-18 19Q-22 3-9-2H9Q22 3 18 19Q0 10-18 19Z', 'red'),
    path('M-10 14Q-21-15 0-34Q21-15 10 14Z', 'ice'),
    path('M-10-19Q-6-29 0-34Q6-29 10-19Z', 'red'),
    gem(0, -5, 7.4, 'aqua', ink), rect(-11, 11, 22, 7, 3, 'blue'),
    line('M0 22V28', '#ffed94', 4), gleam(25, -10, 1.2, '#ffea93'),
  ], 38),

  orbit: () => at(120, 40, [
    oval(0, 0, 64, 14, 'none', '#7254a6', 9),
    oval(0, 0, 64, 14, 'none', '#ffc66d', 5.5),
    line('M-55-7Q-20-19 26-13'),
    gem(45, 10, 16, 'iris', '#79519e'),
    line('M27 11Q44 21 64 10', '#ffe0ac', 3), gleam(42, 2, .81),
    gem(-49, -9, 7.5, 'mint', '#5e65b4'),
  ], -13),

  ufo: () => at(120, 37, [
    path('M-17 1L-35 36H35L17 1Z', '#8cffcf85', 'none'),
    oval(0, 2, 39, 14, 'night'),
    path('M-25-1Q-23-29 0-29Q23-29 25-1', 'aqua'),
    line('M-15-12Q-12-21-4-22', white, 3),
    oval(0, 0, 46, 10, 'iris'),
    ...repeat(5, i => gem(i*17-34, 4-Math.abs(i-2), 3.8, i%2 ? 'mint' : 'gold', ink)),
    gleam(27, 23, .85, '#fff9a5'),
  ], -5),

  astronaut: () => [
    path('M30 111C30-21 210-21 210 111L192 116C191 11 49 11 48 116Z', 'ice'),
    pair([
      rect(24, 81, 29, 53, 13, 'night'), rect(17, 89, 27, 37, 10, 'ice'),
      line('M25 100V115', '#3acfe1', 5),
    ]),
    path('M59 162Q121 194 181 162L170 185Q120 204 70 185Z', 'ice'),
    rect(103, 175, 34, 16, 6, 'night'),
    circle(112, 183, 3.6, '#76ffe1'), line('M121 183H130', '#ffb646', 3),
    rect(102, 13, 36, 14, 6, 'blue'), line('M112 20H129', '#9cf4ee', 3),
  ],

  wizard: () => at(120, 47, [
    oval(0, 1, 54, 11, 'iris'),
    path('M-39 1Q-12-44 8-40L36-31L12-23Q27-18 39 1Q0 13-39 1Z', 'night'),
    line('M-32-6Q1 3 33-7', '#a482f2', 7),
    star(0, -7, .85), line('M35-31V-16', '#f8c974', 2), gem(35, -14, 5),
    gleam(0, -29, .8), gleam(-12, -21, .45),
  ], -5),

  comet: () => [
    path('M36 51Q99 13 163 42L158 70Q103 36 36 51', 'iris', '#9361a7'),
    path('M53 63Q103 34 159 60L158 75Q102 51 53 63', 'mint', '#409aa4'),
    line('M75 43Q102 35 129 44', '#ffe5ab', 4),
    star(162, 54, 1.98, 'gold', amber, 24), gleam(156, 50),
    gleam(54, 34, .84, '#fca448'), gleam(77, 69, .75, '#8159d9'),
  ],

  eclipse: () => [
    pair([
      path('M83 77Q38 80 31 32Q68 60 93 50Q55 48 53 16Q82 40 110 33Z', 'night', amber),
      line('M44 50Q55 67 82 67M68 35Q88 46 100 40', '#ffc979', 3),
      gem(64, 60, 5, 'iris'), line('M62 74L62 93', amber, 2), gem(62, 96, 5),
    ]),
    ...repeat(9, i => at(120, 39, [path('M-4-23L0-34 4-23Z', 'gold', amber, 1.2)], i*40)),
    circle(120, 39, 25, 'gold', amber, 2), circle(117, 36, 21.5, 'night'),
    gleam(107, 29, .89), gleam(131, 56, 1.5),
    path('M120 67L127 78 120 87 113 78Z', 'iris', amber),
  ],


  // 糖果茶会
  bow: () => at(120, 178, [
    path('M0 0C-24-19-31-18-31 0S-24 19 0 0C24 19 31 18 31 0S24-19 0 0Z', 'mint', '#318c94'),
    path('M-17-3L-5 0L-17 3M17-3L5 0L17 3', '#338790', 'none'),
    rect(-7, -8, 14, 16, 5, 'mint', '#318c94'),
    line('M-24-7L-19-6M4-4H0', '#caffe6'),
  ], 0, 1.06),

  berry: () => at(72, 58, [
    path('M0 24Q-24 11-22-6Q-19-23 0-16Q19-23 22-6Q24 11 0 24Z', 'red', '#ac3654'),
    path('M0-14Q-21-8-22-16L-8-20Q-21-30-2-22Q0-32 5-22L18-26L11-20L23-16Q18-8 4-14L0-7Z', 'leaf', '#3b8962'),
    ...[[-12,-3],[0,-2],[12,-3],[-6,7],[6,7],[0,16]].map(([x,y]) => oval(x,y,1.6,2.6,'#ffeaa0','none')),
    line('M-16-7L-15-9',white,3),
  ], -23),

  chef: () => [
    path('M90 45C54 45 69 4 96 18C102 3 135 1 144 18C176 5 182 49 150 45L148 59Q120 65 92 59Z', 'ice'),
    path('M92 44Q120 50 148 44V58Q120 64 92 58Z', '#fffef4', '#8499c2'),
    line('M108 45L104 34M132 45L136 34', '#86a2ca', 3),
    line('M114 53H126', '#e3827e', 3),
  ],

  sugar: () => at(120, 36, [
    path('M-17 0L-40-15L-46-4L-42 3L-46 13L-39 18Z', 'aqua'),
    path('M17 0L40-15L46-4L42 3L46 13L39 18Z', 'aqua'),
    line('M-40-3L-19 0L-33 6M40-3L19 0L33 6','#d4ffff'),
    circle(0, 0, 23, 'rose', '#b64880', 2),
    ...repeat(5, i => at(0,0,[path('M0 0Q2-14 16-15Q9-22 3-22Q-6-14 0 0','#fff3e0','none')], i*72)),
    gleam(-10,-9,.84),
  ], 10),

  toast: () => at(168, 56, [
    path('M-21-7C-34-23-13-27 0-27S34-23 21-7V17Q21 23 15 23H-15Q-21 23-21 17Z', 'gold', amber, 2),
    rect(-17,-17,34,36,7,'cream','none'),
    path('M-13 0Q-17-14-3-11Q12-17 11-3Q20 6 7 10Q-5 17-11 9Q-19 9-13 0Z', white, '#d99762',1.2),
    gem(0,1,7.6),
  ], 23),

  pudding: () => [
    oval(120,52,46,9,'ice'),
    path('M95 27Q120 15 145 27L154 47Q155 55 120 55T86 47Z', 'gold', amber),
    path('M95 27Q118 15 145 27L148 36Q139 33 136 42Q132 47 126 37Q123 32 115 36Q104 41 93 32Z', 'cocoa','#a0584b'),
    oval(120,27,19,5,'cream',amber,1),gem(121,18,9,'red','#913c46'),
    line('M128 13Q130 7 138 7','#408951'), line('M100 40L99 46',white,3),
  ],

  sundae: () => at(165, 51, [
    path('M-19 0L0 35L19 0Z', 'gold', amber),
    line('M-10 14L4 4M-4 22L11 11M-11 9L3 22M-4 4L10 14','#b77446',1.4),
    circle(0,-19,15,'mint','#3c8a89'),circle(0,1,18,'rose','#ae5586'),
    path('M-18 1Q-17 8-9 7Q-4 18 2 8Q14 13 18 1L21 10Q2 17-20 10Z','cream',amber),
    line('M-9-3l3-3M5-6l3 3M-3-27l4-1',white,3),
    gem(7,-33,5.5,'red','#b2395c'),
  ], 29),

  matcha: () => at(66, 52, [
    line('M3-8L15-34',ink,8),line('M3-8L15-34','#ffd479',4),
    path('M-18-10L-15 26Q0 31 15 26L18-10Z','leaf','#388668'),
    path('M-17-9Q-4 8 17-9L17-15H-17Z', 'cream','none'),
    rect(-22,-18,44,9,4,'ice'),
    ...[[-9,21],[0,22],[9,21],[-5,13],[5,13],[10,5]].map(([x,y])=>circle(x,y,3.7,'#583542')),
    line('M-11-3L-10 8', white, 3),
    gleam(-21,-29,.9,'#d38445'),
  ], -17),

  cake: () => [
    oval(120,56,52,8,'cream',amber),
    rect(79,26,82,30,6,'gold', amber),
    line('M82 44H158','#fff1cf',7),line('M84 47H156','#de5d76',3),
    path('M78 30Q77 24 86 24H154Q163 24 162 30Q159 42 147 34Q137 44 125 34Q116 44 105 34Q96 42 90 34Q79 41 78 30Z','rose','#b34b78'),
    ...[96,120,144].map(x=>[rect(x-4,14,8,13,2,'aqua'),path('M'+x+' 4q-10 10 0 10q8 0 0-10','gold','#c07a31',1.3)]),
    gleam(108,45,.72),
  ],

  teapot: () => at(120, 44, [
    path('M28-14C69-23 70 11 30 13L30 4C52 1 54-10 30-5Z', 'gold', amber),
    path('M-27 10Q-46 13-56-11L-65-20L-43-20L-45-13Q-40-3-20-6Z','cream',amber),
    path('M-21-20C-53-7-35 23 0 21S53-8 21-20Z','ice',ink),
    path('M-25-20Q0-40 25-20Q0-14-25-20Z','rose','#ab5686'),
    gem(0,-32,6), line('M-18 17H18','#c28644',4),
    path('M0 6Q-11 17-22-2Q-7-4 0 6M0 6Q11 17 22-2Q7-4 0 6','leaf','#3b8064',1.3),
    daisy(0, -3, .58,'rose'),
    line('M-55-23q-8-6-1-13M-67-22l-4-7','#5b95c2',2.6),
    gleam(48,-23,1,'#ffbd4c'),
  ], -4),


  // 书桌奇想
  glasses: () => [
    pair([
      circle(88,111,24,'#dafaff19','night',3.5),
      line('M71 104l6-7',white,3.2),
      line('M66 121Q73 136 93 135','#d9924f',2.2),
    ]),
    line('M112 108q8-7 16 0M64 106l-9-3M176 106l9-3','#535274',3.5),
  ],

  pencil: () => at(69, 59, [
    ...[-1,1].map(dir=>at(0,0,[
      rect(-24,-6,43,12,1, dir===1?'gold':'aqua'),
      path('M19-6L32 0 19 6Z','cream'),
      path('M26-3L32 0 26 3Z',ink,'none'),
      rect(-29,-6,8,12,2,'red'),line('M-18-4V4',white,3),
      line('M-11-2H14',white,1.8),
    ], dir*33)),
    gem(0,0,6,'rose'),
  ], -19),

  book: () => [
    path('M70 15L120 26 170 15 176 48 120 63 64 48Z','blue'),
    path('M71 15Q94 9 120 25Q146 9 169 15L170 43Q147 39 120 56Q93 39 70 43Z','cream',amber),
    line('M120 27V54','#c18a68'),
    pair([line('M80 24Q96 23 109 30M80 32Q96 31 109 38','#b88d75',1.9)]),
    path('M135 18L135 52 142 45 149 47 149 13Z','red','#ae405a'),
  ],

  paint: () => at(171, 58, [
    path('M-16 17C-40-4-16-31 8-26C36-22 28-4 15-4S14 10 9 18Q-3 28-16 17Z','cream',amber),
    ...[[-16,3,'red'],[-16,-9,'gold'],[-6,-17,'mint'],[7,-16,'iris']].map(([x,y,t])=>circle(x,y,4.8,t)),
    circle(-5,8,4.5,'#ab7449'),line('M-8 22L20-14',ink,6),
    line('M-7 21L17-10','#d99449',3),
    path('M12-14Q18-23 27-28Q29-10 17-9Z','blue'),line('M10-11L16-6','#7ca6c9',4),
  ], 19),

  tie: () => [
    path('M73 157L120 168L167 157 146 187 120 173 94 187Z','ice'),
    path('M120 171L133 198 120 210 107 198Z','blue'),
    line('M112 192L125 185M116 202L129 195','#ffc862',3),
    path('M108 167H132L126 180H114Z','blue'),
    line('M115 171H124','#d2e1ff'),
  ],

  beret: () => at(120, 36, [
    path('M-5-17Q-7-31 3-29Q6-27 2-18Z','night'),
    path('M-43 9Q-66-7-20-19Q25-32 47-6Q61 10 32 13Z','iris','#634499'),
    path('M-42 7Q0-1 36 9L32 20Q0 12-40 17Z','night'),
    line('M-34-6Q-26-11-14-13','#fce3ff',3.5),star(22,8,.73),
  ], -12),

  music: () => [
    line('M29 112C23-18 217-18 211 112',ink,13),
    line('M29 112C23-18 217-18 211 112','#d892fd',7),
    pair([
      rect(25,83,32,53,15,'night'),rect(16,90,28,43,14,'iris'),
      line('M22 105V117M29 99V123M36 105V117','#f3e2ff',3),
    ]),
    path('M176 37V16L198 11V31Q183 39 186 29Q187 26 194 26V19L180 22V37Q163 45 168 35Q170 32 176 32Z','gold',amber,1.3),
  ],

  detective: () => [
    line('M181 108Q213 143 179 163Q164 173 165 143','#ad743a',4),
    line('M181 108Q213 143 179 163Q164 173 165 143','#fff0bd',1.7),
    circle(152,111,26,'#fff7cc29','#a56e42',5),
    circle(152,111,26,'none','#ffe291',2.2),
    line('M133 106Q136 97 146 94',white,3),gem(181,109,5),gem(165,143,5),
    path('M68 157Q75 139 92 143Q113 143 120 154Q127 143 148 143Q165 139 172 157Q162 149 154 156Q140 170 120 158Q100 170 86 156Q78 149 68 157Z','cocoa','#6f4053'),
  ],

  plane: () => [
    line('M35 86L40 77M48 71L56 68M65 65Q71 67 77 69M86 73Q97 72 99 62M96 54Q85 52 83 60M86 68Q94 74 104 70M112 66L124 58','#6775cb',2.8),
    path('M102 39L186 14L157 73L135 57L125 66L124 49Z','ice','#485da4'),
    path('M186 14L124 49L125 66L135 53Z','aqua','#4764b8'),
    path('M125 66L135 53L143 60Z','blue','#4764b8'),
    line('M147 54L155 60L167 39',white,3),
    gleam(193,45,1,'#e9983d'),
  ],

  graduate: () => [
    path('M78 27V54Q120 69 162 54V27Z','night'),
    path('M51 29L120 6 189 29 120 51Z','blue','#262a51',2.5),
    line('M68 29L120 45 165 31','#879efb'),
    line('M120 28L176 36V59','#ffcc64',3.5),
    gem(120,28,5.4),gem(176,59,6),
    path('M174 63L165 82Q177 87 187 82L179 63Z','gold',amber),
    pair([path('M67 157L120 175 120 196 84 181Z','night'),line('M77 165L114 180','#ffcb69',3)]),
    star(120,183,1.2),gleam(119,181,.66),
  ],
};

// 每个实例只需要当前用到的渐变。复用静态字符串，换图时不重建服饰。
const cache = new Map();
export function outfitMarkup(id) {
  if (typeof id !== 'string' || !Object.hasOwn(designs, id)) return '';
  if (!cache.has(id)) {
    const layers = join([designs[id]()]);
    const colors = [];
    for (const [name, stops] of Object.entries(paints)) {
      if (!layers.includes('url(#wear-' + name + ')')) continue;
      colors.push('<linearGradient id="wear-' + name + '" x1=".14" y1=".04" x2=".6" y2="1">' +
        stops.map((color, i) => '<stop offset="' + (i / 2) + '" stop-color="' + color + '"/>').join('') +
        '</linearGradient>');
    }
    cache.set(id, '<defs>' + colors.join('') + '</defs><g stroke-linejoin="round" stroke-linecap="round">' + layers + '</g>');
  }
  return cache.get(id);
}

import { clamp } from './pixels.js';
import { AMBER, CREAM, FLAME, ICE, MINT, NAVY, SLATE, STEEL, board, cloud, confetti, dream, ease, fill, head, hero, mix, pen, puff, rand, rim, rnd, stroke, usePen, words } from './world.js';

/** The robot tries three flights: at sunrise through a ring, at night to the moon. */
export function liftOff(root) {
  const night = root.classList.contains('night');
  const height = 204, lift = night ? 19 : 0, deck = 153 - lift, horizon = 108;
  const deep = '#0c1a31', ocean = '#174768', blue = '#397795', teal = '#46babc';
  const gold = '#ffc44d', orange = '#ff672a', rust = '#b83621', sunlit = '#fffedc';
  const lerp = (from, to, ratio) => from + (to - from) * ratio;
  const phase = (value, start, end) => ease((value - start) / (end - start));
  const sides = [-1, 1];
  let pad, intake, goal, moon, sky, landing, scale;

  function layer(width, depth, draw) {
    const surface = Object.assign(document.createElement('canvas'), {width, height: depth});
    const previous = usePen(surface.getContext('2d'));
    draw();
    usePen(previous);
    return surface;
  }

  function stamp(image, left, top, zoom = 1, angle = 0, pivot = 0) {
    pen.save();
    pen.imageSmoothingEnabled = false;
    pen.translate(rnd(left), rnd(top));
    pen.rotate(angle);
    pen.scale(zoom, zoom);
    pen.drawImage(image, -Math.floor(image.width / 2), -pivot);
    pen.restore();
  }

  function glow(left, top, radius, color) {
    const light = pen.createRadialGradient(left, top, 0, left, top, radius);
    light.addColorStop(0, color);
    light.addColorStop(1, color.slice(0, 7) + '00');
    fill(left - radius, top - radius, 2 * radius, 2 * radius, light);
  }

  function sparkle(left, top, size, color) {
    fill(left - size, top, 2 * size + 1, 1, color);
    fill(left, top - size, 1, 2 * size + 1, color);
    if (size > 3) fill(left - 1, top - 1, 3, 3, color);
  }

  function highSky(width, above) {
    if (night) {
      glow(width * .18, above + 189, width * .5, '#36f4e757');
      glow(moon.center, above + moon.top + moon.radius * .55, moon.radius * 1.24, '#85fff76e');
      for (let index = 0; index < width * (above + height) / 510; index++) {
        const left = rnd(rand() * width), top = rnd(rand() * (above + height));
        if (Math.abs(left - width / 2) < Math.min(180, width * .45) && top < above) continue;
        const tint = [ICE, '#6493b1', '#33718e', '#ffd59a', '#507b99'][index % 5];
        if (index % 15) fill(left, top, 1, 1, tint);
        else {
          glow(left, top, 6, '#6fffea50');
          sparkle(left, top, index % 2 + 1, index % 3 ? CREAM : MINT);
        }
      }
      for (const [left, top] of [[width * .04, above * .36], [width * .91, above * .19]]) {
        for (let offset = 0; offset < 28; offset++) fill(left + offset, top - offset * .43, 1, 1, ['#b9ffe8','#66b5bf','#357391','#235375'][Math.floor(offset / 7)]);
        sparkle(left, top, 1, CREAM);
      }
    } else {
      const span = Math.min(177, width * .33);
      for (const [left, base, size, tint] of [[-.58,.24,.92,'#e6f6ff'],[.59,.17,.76,'#effaff'],[-.52,1.05,1,'#fffdf3'],[.54,.97,1,'#fffdf3']]) {
        const start = left < 0 ? span * left : width - span * (size - left + .16);
        cloud(start, base * above, size * span, tint);
        fill(start + 8, base * above + 12, size * span * .68, 2, tint);
      }
    }
  }

  function lighthouse(left, top) {
    puff(left, top, 29, 5, blue);
    puff(left + 4, top - 3, 24, 4, '#498781');
    for (let row = 0; row < 25; row++) {
      const span = 3 + Math.floor(row / 10), band = row >= 7 && row < 14;
      fill(left - span, top - 30 + row, 2 * span + 1, 1, band ? orange : CREAM);
      fill(left + span - 2, top - 30 + row, 3, 1, band ? rust : ICE);
    }
    fill(left - 1, top - 12, 3, 6, ocean);
    rim(left - 4, top - 37, 9, 8, gold, ocean);
    fill(left - 2, top - 36, 2, 5, CREAM);
    fill(left - 6, top - 30, 13, 2, ocean);
    fill(left - 5, top - 38, 11, 2, rust);
    fill(left - 3, top - 40, 7, 2, orange);
    fill(left, top - 44, 1, 5, ocean);
    fill(left + 6, top - 14, 12, 8, CREAM);
    fill(left + 9, top - 12, 3, 6, blue);
    for (let row = 0; row < 4; row++) fill(left + 4 + row, top - 14 - row, 16 - row * 2, 1, row ? orange : rust);
  }

  function shrub(left, top, radius) {
    puff(left, top, radius, radius, '#154659');
    for (let leaf = 0; leaf < radius * radius * .6; leaf++) {
      const angle = rand() * 6.28, distance = Math.sqrt(rand());
      const across = Math.cos(angle) * distance, rise = Math.sin(angle) * distance;
      const tint = ['#11364d','#175360','#216663','#408d76','#79b477','#c5d574'][clamp(Math.floor(2 - 2.4 * rise + across + rand()), 0, 5)];
      fill(left + across * radius, top + rise * radius, 3, 2, tint);
      fill(left + across * radius + 1, top + rise * radius - 1, 1, 3, tint);
    }
  }

  function sunrise(width) {
    const sun = Math.max(rnd(width * .538), intake + 50);
    glow(sun, 95, 100, '#ffdb78bb');
    puff(sun, 96, 38, 38, '#ffe59c');
    puff(sun, 96, 33, 33, '#ffab58');
    for (let row = 0; row < 7; row++) fill(sun - 34, 76 + row * 5, 69, 1 + Math.floor(row / 3), '#ffebaa');
    fill(sun - 49, 73, 37, 2, sunlit);
    fill(sun + 14, 83, 39, 2, sunlit);
    for (const side of sides) {
      for (let index = 0; index < 4; index++) {
        const size = Math.min(178, width * .29) - index * 12;
        const left = sun + side * (width * (.57 - index * .132)) - size / 2;
        const base = 75 + index * 10;
        cloud(left, base, size, '#fffbee');
        cloud(left + 4, base + 9, size, '#ffe4c4');
        cloud(left + 3, base + 17, size, '#ffd1ab');
      }
    }
    for (let col = 0; col < width; col++) {
      const distance = Math.abs(col - sun);
      const peak = 108 - Math.min(1, Math.max(0, distance - 36) / 52) * (12 + Math.sin(col / 23) * 6 + Math.sin(col / 8) * 2 + rand());
      fill(col, peak, 1, horizon - peak, '#a2bfc1');
      const edge = 109 - Math.min(1, Math.max(0, distance - 65) / 50) * (7 + Math.sin(col / 13) * 3 + rand());
      fill(col, edge, 1, Math.max(0, horizon - edge), '#709da9');
    }
    fill(0, horizon, width, 57, '#52b6c3');
    fill(0, horizon, width, 2, '#fffddf');
    for (let index = 0; index < width * 1.65; index++) {
      const left = rand() * width, level = rand() * 50;
      const reflected = Math.abs(left - sun) < 9 + rand() * 27 + level * .28;
      const palette = reflected ? [sunlit, CREAM, '#ffdf91'] : ['#3c98b0', '#79d7d7', '#328aa4', '#b2eee0'];
      fill(left, horizon + 2 + level, 2 + rand() * 9, 1, palette[index % palette.length]);
    }
    lighthouse(width - 32, 116);
    const sail = Math.max(rnd(width * .685), sun + 43);
    for (let row = 0; row < 13; row++) {
      fill(sail - row * .55, 105 + row, row * .55, 1, CREAM);
      fill(sail + 1, 107 + row, row * .41, 1, orange);
    }
    fill(sail, 104, 1, 17, ocean);
    fill(sail - 9, 119, 17, 2, ocean);
    fill(sail - 7, 121, 13, 1, ocean);
    for (const [across, level] of [[.84,35],[.869,40],[.891,30]]) {
      const left = rnd(width * across);
      stroke(left - 4, level, left, level + 1, blue);
      stroke(left, level + 1, left + 4, level, blue);
    }
    fill(0, 150, width, 54, ocean);
    fill(0, 150, width, 2, sunlit);
    fill(0, 152, width, 3, ICE);
    for (let left = 0; left < width; left += 22) {
      rim(left, 156, 22, 14, NAVY, blue);
      stroke(left + 3, 166, left + 16, 157, STEEL, 2);
    }
    for (let left = -4; left < width + 12; left += 11) shrub(left, 177 + rand() * 5, 9 + rnd(rand() * 8));
    fill(0, 184, width, 20, NAVY);
    fill(0, 184, width, 3, SLATE);
    fill(0, 184, width, 1, ICE);
    for (let left = 0; left < width; left += 20) {
      fill(left, 189, 14, 1, blue);
      fill(left + 6, 196, 19, 2, ocean);
    }
    for (let left = -5; left < width + 15; left += 16) shrub(left, 212 + rand() * 6, 11 + rnd(rand() * 6));
  }

  function lunarSurface(left) {
    return moon.top + moon.radius - Math.sqrt(Math.max(0, moon.radius ** 2 - (left - moon.center) ** 2));
  }

  function planets(width) {
    const {center, top, radius} = moon;
    const tones = ['#fffbd7','#e1ecdc','#bcd5d7','#96b6c7','#6b8da8','#466584','#2e496b'];
    for (let row = 0; row <= height - top; row++) {
      const span = rnd(Math.sqrt(radius ** 2 - (radius - row) ** 2));
      const cut = center - span * .22 + radius * .56 - row * .24;
      for (let left = center - span; left <= Math.min(width, center + span); left++) {
        const shadow = (left - cut) / radius;
        const shade = shadow < 0 ? 1 + shadow * 1.3 + row / radius : 3.8 + shadow * 2.3;
        const tint = left < center - span + 3 || row < 3 ? sunlit : mix(left, row, shade, tones);
        fill(left, top + row, 1, 1, tint);
      }
    }
    for (const [across, down, size] of [[-.52,.34,.11],[.06,.26,.14],[.49,.38,.21],[-.25,.58,.19],[-.66,.69,.16],[.21,.86,.28],[-.08,.41,.05],[.25,.49,.045],[-.36,.84,.07],[-.77,.48,.05],[.19,.12,.06],[.38,.58,.09]]) {
      const left = center + across * radius, level = top + down * radius;
      const wide = rnd(radius * size), tall = rnd(wide * (.34 + down * .42));
      const shade = across > .22 ? 3 : 0;
      puff(left, level + 2, wide + 1, tall, tones[shade]);
      puff(left, level, wide, tall, tones[shade + 3]);
      puff(left + 1, level + 2, wide - 1, tall - 1, tones[shade + 2]);
      if (wide > 10) {
        fill(left - wide / 3, level + tall - 2, wide * .8, 1, tones[shade + 1]);
        fill(left - wide / 2, level - tall, wide * .7, 1, tones[shade + 3]);
      }
    }
    const earth = width * .18;
    for (let col = 0; col < width; col++) {
      const level = rnd(112 + (col - earth) ** 2 / Math.min(width * 1.17, width * width / 375));
      if (level > height + 5) break;
      fill(col, level - 5, 1, 9, '#37ddd959');
      fill(col, level - 2, 1, 4, '#abfff0');
      for (let row = level; row < height; row++) {
        const land = Math.sin(col * .057 + row * .13) + Math.cos(col * .043 - row * .18) + .38 * Math.sin(col * .2 + row * .27) + rand() * .32;
        const palette = land > .45 ? ['#68e3c7','#2cbaad','#178487','#146074'] : ['#49c8d9','#2286ae','#195986','#153c67'];
        fill(col, row, 1, 1, mix(col, row, (row - level) / 20, palette));
      }
      if (Math.sin(col / 11) > -.34) fill(col, level + 7 + Math.sin(col / 18) * 2, 1, 2, '#b5f9ef');
      if (Math.cos(col / 21) > -.15) fill(col, level + 32 + Math.sin(col / 11) * 4, 1, 3, '#70d5de');
    }
  }

  function crowd(width) {
    const start = night ? 0 : Math.max(intake + 56, rnd(width * .66));
    const end = night ? pad + 116 : width;
    const bottom = night ? 215 : 186;
    const spectator = layer(31, 47, () => hero(15, 46, {kit:'grey', t:1}));
    const count = Math.floor((end - start) / 19);
    for (let row = 0; row < 2; row++) {
      for (let seat = 0; seat < count - 1 + row; seat++) {
        const left = end - (seat + 1 - row * .5) * 19;
        stamp(spectator, left, bottom - 37 - (1 - row) * 9, row ? .66 : .56);
      }
    }
    const left = end - 19 * count - 2;
    rim(left, bottom - 15, end - left + 2, 16, ocean, deep);
    fill(left + 1, bottom - 14, end - left, 2, ICE);
    fill(left + 1, bottom - 11, end - left, 1, orange);
    for (let offset = left + 4; offset < end - 7; offset += 10) {
      stroke(offset, bottom - 8, offset + 3, bottom - 6, blue, 2);
      stroke(offset + 3, bottom - 5, offset, bottom - 3, blue, 2);
    }
  }

  function tower() {
    const center = pad - 51;
    pen.save();
    pen.translate(0, -lift);
    fill(center - 1, 31, 2, 20, NAVY);
    fill(center - 2, 33, 4, 3, orange);
    glow(center, 34, 9, '#ff8c3755');
    for (let level = 52; level < 149; level += 19) {
      stroke(center - 9, level, center + 8, level + 18, STEEL, 2);
      stroke(center + 8, level, center - 9, level + 18, STEEL, 2);
      rim(center - 12, level, 25, 4, SLATE);
    }
    for (const offset of [-11, 8]) {
      rim(center + offset, 49, 5, 106, SLATE);
      fill(center + offset + 3, 50, 1, 103, ICE);
    }
    rim(center - 13, 44, 28, 12, STEEL);
    fill(center - 12, 45, 26, 2, CREAM);
    for (let index = 0; index < 4; index++) fill(center - 10 + index * 6, 49, 4, 3, night ? gold : ICE);
    for (const level of [68, 110]) {
      rim(center - 15, level, 33, 5, SLATE);
      fill(center - 14, level + 1, 31, 1, CREAM);
      fill(center - 13, level - 5, 26, 1, STEEL);
      for (let index = -12; index <= 12; index += 6) fill(center + index, level - 4, 1, 4, STEEL);
    }
    pen.restore();
  }

  function pier() {
    const left = pad - 76;
    for (const offset of [3,38,87,132,179]) {
      rim(left + offset, deck + 8, 13, 26, STEEL);
      fill(left + offset + 3, deck + 11, 2, 21, SLATE);
    }
    rim(left - 4, deck + 27, 204, 7, STEEL);
    fill(left - 3, deck + 28, 202, 1, ICE);
    rim(left, deck, 197, 12, ocean);
    fill(left + 1, deck + 1, 195, 2, ICE);
    fill(left + 2, deck + 4, 193, 6, NAVY);
    for (let offset = 6; offset < 192; offset += 9) stroke(left + offset, deck + 9, left + offset + 4, deck + 5, gold, 2);
    for (const offset of [-34, 34]) {
      rim(pad + offset - 1, deck - 11, 4, 11, SLATE);
      rim(pad + offset - 2, deck - 13, 6, 5, orange);
    }
    rim(pad - 33, deck + 10, 66, 22, STEEL);
    for (const offset of [-29, 28]) fill(pad + offset, deck + 15, 2, 11, ICE);
    rim(intake - 33, deck + 10, 66, 21, NAVY);
    fill(intake - 31, deck + 12, 62, 1, SLATE);
  }

  function hardware(state, kit) {
    const {step, p:progress, run} = state;
    const collected = step === 'collect' ? kit.gather(state, intake, 103 - lift) : 1;
    const charge = step === 'train' ? phase(progress, .04, .93) : step === 'try' || step === 'yours' ? 1 : 0;
    const power = (run + charge) / 3;
    for (const level of [68 - lift, 110 - lift]) {
      const reach = step === 'train' ? 1 - phase(progress, .65, 1) : step === 'try' || step === 'yours' ? 0 : 1;
      rim(pad - 35, level, 4 + reach * 17, 5, SLATE);
      fill(pad - 34, level + 1, 2 + reach * 17, 1, ICE);
    }
    board(pad, deck + 12, state);
    for (let index = 0; index < 12; index++) {
      const active = index < Math.floor(power * 12);
      fill(intake - 29 + index * 5, deck + 16, 4, 10, active ? run === 2 ? MINT : AMBER : STEEL);
      if (active) fill(intake - 29 + index * 5, deck + 16, 4, 2, CREAM);
    }
    pen.save();
    pen.translate(0, -lift);
    const attached = step !== 'try' && step !== 'yours';
    rim(pad + (attached ? 11 : 39), 129, attached ? 47 : 19, 7, STEEL);
    fill(pad + (attached ? 12 : 40), 131, attached ? 45 : 17, 2, power ? gold : SLATE);
    if (step === 'train') {
      const pulse = pad + 41 - (progress * 4 % 1) * 25;
      glow(pulse, 132, 12, '#ffc355cc');
      fill(pulse, 130, 6, 5, sunlit);
    }
    rim(intake - 26, 99, 52, 25, ocean);
    fill(intake - 23, 101, 46, 20, deep);
    for (let row = 0; row < 4; row++) {
      for (let col = 0; col < 6; col++) {
        if (col + 6 * row >= collected * 24) continue;
        const trained = col + row * 6 < power * 24;
        fill(intake - 20 + col * 7, 116 - row * 4, 6, 3, trained ? [MINT, ICE, teal][(row + col) % 3] : [gold, CREAM, orange][(row + col) % 3]);
      }
    }
    rim(intake - 29, 96, 58, 6, SLATE);
    fill(intake - 27, 97, 54, 1, ICE);
    fill(intake - 20, 98, 40, 2, deep);
    rim(intake - 35, 120, 70, 33, STEEL);
    fill(intake - 34, 121, 68, 2, ICE);
    for (const [index, id] of ['gpu','host'].entries()) {
      const side = index * 2 - 1, left = intake + side * 16, top = 137;
      const elapsed = step === 'collect' ? -1 : step === 'fit' ? state.t - index * 1.65 : 2;
      const plug = phase(elapsed, .95, 1.55);
      rim(left - 13, top - 13, 27, 27, deep, plug === 1 ? MINT : NAVY);
      for (let pin = -8; pin < 10; pin += 4) fill(left + pin, top - 4, 2, 9, STEEL);
      const mode = elapsed < 0 ? '' : elapsed < .8 ? 'spin' : 'lock';
      const tile = lerp(32, 21, plug) * scale / (matchMedia('(max-width:760px)').matches ? 34 : 44);
      kit.slot(id, left + side * (1 - plug) * 20, lerp(67, top, plug) - lift, mode, tile);
    }
    pen.restore();
  }

  function chip(left, top, ready) {
    const light = ready ? MINT : gold;
    for (const offset of [-6, -2, 2, 6]) {
      fill(left + offset, top - 12, 2, 25, light);
      fill(left - 12, top + offset, 25, 2, light);
    }
    rim(left - 10, top - 10, 21, 21, deep, light);
    rim(left - 8, top - 8, 17, 17, ocean, teal);
    if (ready) {
      stroke(left - 5, top, left - 2, top + 3, MINT, 2);
      stroke(left - 2, top + 3, left + 4, top - 4, MINT, 2);
    } else sparkle(left, top, 5, gold);
  }

  function rocket(pilot, blink, loaded) {
    return layer(69, 104, () => {
      pen.translate(34, 0);
      for (const side of sides) {
        pen.save();
        pen.scale(side, 1);
        for (let row = 0; row < 38; row++) {
          const span = Math.min(21, Math.floor(row * .75));
          fill(10, 62 + row, span, 1, deep);
          if (span > 3 && row < 36) fill(11, 62 + row, span - 3, 1, row > 27 ? rust : FLAME);
          if (span > 5 && row < 29) fill(7 + span, 62 + row, 1, 1, gold);
        }
        fill(19, 91, 10, 3, CREAM);
        fill(27, 88, 2, 3, gold);
        fill(17, 98, 16, 4, deep);
        fill(18, 99, 14, 1, SLATE);
        pen.restore();
      }
      rim(-12, 88, 25, 13, STEEL, deep);
      rim(-14, 97, 29, 5, ocean, deep);
      for (let slot = -9; slot <= 9; slot += 4) fill(slot, 93, 2, 4, deep);
      for (let row = 0; row < 92; row++) {
        const span = rnd(Math.min(20, 1 + 19 * Math.sin(Math.min(1, row / 40) * 1.57), 16 + (91 - row) * .34));
        const band = row > 22 && row < 28 || row > 81 && row < 87;
        fill(-span, row, span * 2 + 1, 1, deep);
        if (row < 2 || row > 89) continue;
        fill(-span + 2, row, span * 2 - 3, 1, band ? CREAM : orange);
        if (span > 7) {
          fill(span - 6, row, 5, 1, band ? ICE : rust);
          fill(span - 9, row, 3, 1, band ? '#e1f5ea' : FLAME);
          fill(-span + 3, row, 3, 1, band ? sunlit : '#ffa04c');
        }
      }
      for (let row = 0; row < 10; row++) fill(-5 - row * .63, row + 9, 2, 1, sunlit);
      puff(0, 48, 19, 19, rust);
      puff(0, 46, 19, 19, deep);
      puff(0, 46, 17, 17, ICE);
      puff(0, 46, 15, 15, ocean);
      puff(0, 47, 14, 14, deep);
      if (pilot) {
        fill(-7, 52, 15, 8, FLAME);
        head(0, 52, 'orange', false, blink);
        rim(-5, 52, 11, 9, CREAM);
        fill(-3, 54, 1, 5, deep);
        fill(0, 54, 4, 1, deep);
        stroke(3, 55, 1, 58, deep);
      }
      for (const side of sides) {
        fill(side * 16 - 1, 45, 2, 2, CREAM);
        fill(side * 13 - 1, 68, 2, 10, rust);
      }
      if (loaded) stamp(core, 0, 65, .6);
      else {
        rim(-8, 67, 17, 12, rust);
        for (let row = 0; row < 3; row++) fill(-5, 69 + row * 3, 11, 2, NAVY);
      }
    });
  }

  const core = layer(27, 27, () => chip(13, 13, false));
  const ships = [rocket(true, false, false), rocket(true, true, false), rocket(true, false, true), rocket(true, true, true), rocket(false, false, false)];

  function route(distance) {
    const across = distance * distance * (night ? 3 - 2 * distance : 2 - distance);
    const left = lerp(pad, goal.left, across);
    const top = night ? lerp(102 - lift, goal.top, distance) - Math.sin(distance * Math.PI) * 44 : goal.top + 57 * (1 - distance) ** 3;
    return {left, top};
  }

  function hoop(front, crossed) {
    const {left, top} = goal;
    const palette = crossed ? [deep, '#19777b', teal, MINT, CREAM] : [NAVY, rust, orange, gold, sunlit];
    if (!front) {
      glow(left, top, 45, crossed ? '#69ffceaa' : '#ffb93299');
      if (!crossed) {
        sparkle(left, top, 8, rust);
        sparkle(left, top, 6, sunlit);
      }
    }
    for (let row = -31; row <= 31; row++) {
      const span = rnd(Math.sqrt(1 - (row / 31) ** 2) * 15);
      const edge = left + (front ? -span : span);
      const panel = Math.abs(row) === 18 || Math.abs(row) === 26;
      fill(edge - 5, top + row, 11, 1, palette[0]);
      if (panel || Math.abs(row) === 31) continue;
      fill(edge - 4, top + row, 9, 1, palette[1]);
      fill(edge - 3, top + row, 6, 1, palette[front ? 3 : 2]);
      fill(edge - 3, top + row, 2, 1, palette[front ? 4 : 3]);
    }
    if (front) {
      for (const side of sides) {
        rim(left - 7, top + 30 * side - 3, 15, 7, STEEL);
        fill(left - 5, top + 30 * side - 1, 11, 3, crossed ? MINT : gold);
      }
      sparkle(left - 15, top - 13, 4, CREAM);
    }
  }

  function canopy({left, top, open, zoom}) {
    const level = rnd(top - 51 * zoom - 5);
    const depth = Math.min(level - 1, rnd(17 * open));
    if (depth < 2) return;
    for (const side of sides) {
      for (const offset of [11, 30]) stroke(left + 16 * zoom * side, top - 8, left + offset * side * open, level - 1, night ? ICE : ocean);
    }
    for (let row = 0; row <= depth; row++) {
      const span = rnd(31 * open * Math.sqrt(1 - (row / depth) ** 2));
      fill(left - span, level - row, span * 2 + 1, 1, NAVY);
      if (row === 0 || row === depth || span < 2) continue;
      fill(left - span + 1, level - row, span * 2 - 1, 1, FLAME);
      fill(left - span * .65, level - row, span * 1.3, 1, CREAM);
      fill(left - span * .24, level - row, span * .48, 1, orange);
    }
  }

  function range(run) {
    if (run === 0) return .42;
    if (run === 1) return night ? .74 : 1 - 47 / (goal.left - pad);
    return 1;
  }

  function flight(state) {
    const {step, p:progress, win} = state;
    const parked = {left:pad, top:102 - lift, angle:0, zoom:1, open:0, thrust:0, distance:0};
    if (step === 'train') parked.thrust = phase(progress, .76, 1);
    if (step !== 'try' && !(night && step === 'yours')) return parked;
    const ratio = step === 'yours' ? 1 : progress;
    const outbound = win ? night ? .94 : .54 : .47;
    const distance = range(state.run) * phase(ratio, 0, outbound);
    const position = route(distance);
    const zoom = lerp(1, .59, phase(distance, 0, .29));
    const angle = (night ? 1.47 : 1.57) * phase(distance, 0, .34) * (night ? 1 - phase(distance, .71, .96) : 1);
    if (night && win || ratio < outbound) {
      const thrust = win && night ? 1 - phase(ratio, .82, .95) : win ? 1 : 1 - phase(ratio, .35, .47);
      return {...position, distance, angle, zoom, thrust, open:0};
    }
    const back = phase(ratio, outbound, .99);
    if (!win) {
      const open = phase(ratio, .54, .64) * (1 - phase(ratio, .84, .96));
      const drift = Math.max(position.top, 48);
      const drop = lerp(position.top, drift, phase(ratio, .49, .64));
      return {
        left: lerp(position.left, pad, back), top: lerp(drop, parked.top, back ** 2),
        angle: angle * (1 - phase(ratio, .47, .59)) - Math.sin(back * Math.PI * 2) * .09,
        zoom: lerp(zoom - open * .08, 1, phase(back, .6, 1)), open, thrust:0, distance
      };
    }
    const turn = phase(ratio, .54, .72);
    const returnTrip = phase(ratio, .68, .99);
    return {
      left:lerp(position.left, pad, returnTrip) + 51 * Math.sin(turn * Math.PI),
      top:lerp(position.top + 52 * turn, 102, returnTrip) - 23 * Math.sin(returnTrip * Math.PI),
      angle:1.57 + Math.PI * turn + 1.57 * phase(returnTrip, .46, 1),
      zoom:lerp(zoom, 1, phase(returnTrip, .43, 1)), open:0, thrust:1 - phase(ratio, .91, 1), distance
    };
  }

  function exhaust(ship, time) {
    const {left, top, zoom, angle, thrust} = ship;
    if (thrust <= 0) return;
    const length = (34 + Math.sin(time * 38) * 4) * thrust * zoom;
    const tail = 48 * zoom, across = -Math.sin(angle), down = Math.cos(angle);
    glow(left + across * (tail + 6), top + down * (tail + 6), 32 * zoom, '#ffa32bbd');
    for (const [size, tint] of [[1,FLAME],[.78,gold],[.53,sunlit]]) {
      for (let row = 0; row < length * size; row++) {
        const radius = rnd(9 * zoom * (size - row / length));
        fill(left + across * (tail + row) - radius, top + down * (tail + row) - radius, radius * 2 + 1, radius * 2 + 1, tint);
      }
    }
  }

  function steam(progress) {
    if (!progress || progress >= 1) return;
    for (const side of sides) {
      for (let index = 0; index < 6; index++) {
        const drift = clamp(progress * 1.42 - index * .078);
        const size = Math.sin(drift * Math.PI) * (7 + index % 3 * 3);
        if (size < 1) continue;
        const left = pad + side * (12 + drift * 54), top = deck - 3 - drift * (9 + index % 3 * 9);
        puff(left, top, size, size * .75, night ? SLATE : ICE);
        puff(left, top - 3, size, size * .72, night ? ICE : CREAM);
      }
    }
  }

  function flag(left, ground, progress) {
    const raised = 1 - phase(progress, .15, .29);
    const level = ground - 49 - raised * 11;
    const tilt = raised * 11;
    stroke(left, ground - raised * 10, left - tilt, level, deep, 3);
    stroke(left, ground - raised * 10, left - tilt, level, CREAM);
    puff(left - tilt + 1, level, 2, 2, gold);
    const span = rnd(33 * phase(progress, .23, .36));
    if (span > 0) {
      fill(left - tilt + 2, level + 3, span, 18, rust);
      fill(left - tilt + 2, level + 3, span, 16, FLAME);
      fill(left - tilt + 2, level + 3, span, 1, '#ff9652');
      if (span === 33) {
        words(left + 16, level + 8, 'PTA');
        fill(left + 27, level + 13, 2, 2, gold);
      }
    }
  }

  function handoff(ship, progress, time) {
    const travel = phase(progress, 0, night ? .22 : .41);
    const arrive = night ? {left:moon.center, top:moon.top} : landing;
    const left = lerp(ship.left, arrive.left, night || !landing.beside ? travel : phase(progress, 0, .29));
    let ground = lerp(ship.top + 20, arrive.top, travel) - Math.sin(travel * Math.PI) * 26;
    if (!night && landing.beside) {
      const glide = lerp(ship.top + 20, 60, phase(progress, 0, .15));
      ground = lerp(glide, arrive.top - 9, phase(progress, .25, .37)) + 9 * phase(progress, .37, .41);
    }
    if (night && travel > .5) {
      flag(left + 14, ground + 2, progress);
      if (progress < .29) stroke(left + 8, ground - 24, left + 13, ground - 25, orange, 3);
    }
    const cheering = progress > (night ? .29 : .41);
    if (!night && !cheering) {
      for (const side of sides) {
        const boot = left + side * 4;
        fill(boot - 2, ground, 5, 8, orange);
        fill(boot - 1, ground, 3, 11, gold);
        fill(boot, ground, 1, 7, CREAM);
      }
    }
    hero(left, ground, {pose:cheering ? 'cheer' : 'stand', t:time});
    const deliver = phase(progress, night ? .28 : .36, .49);
    const chipLeft = lerp(left - 24, landing.left + (night ? 0 : -30), deliver);
    const chipTop = lerp(ground - 20, landing.top - 24, deliver) - 12 * Math.sin(deliver * Math.PI);
    if (deliver > 0) {
      glow(chipLeft, chipTop, 32, '#55ffbca8');
      chip(chipLeft, chipTop, deliver > .92);
      if (deliver === 1) {
        sparkle(chipLeft - 13, chipTop - 16, 3, night ? CREAM : orange);
        sparkle(chipLeft + 15, chipTop + 11, 2, night ? gold : teal);
      }
    }
    confetti(arrive.left - (night ? 12 : 0), arrive.top - 41, (progress - (night ? .29 : .41)) / .55, 56);
  }

  function landscape(width) {
    const canvas = root.querySelector(':scope > canvas'), fieldBox = root.querySelector('.box').getBoundingClientRect(), bounds = canvas.getBoundingClientRect();
    scale = bounds.width / width;
    const above = canvas.height - height;
    const room = (bounds.right - fieldBox.right) / scale;
    const fieldLevel = (fieldBox.bottom - bounds.top) / scale - above;
    const beside = room > (night ? 43 : 60);
    const appsBottom = (root.querySelector('.apps').getBoundingClientRect().bottom - bounds.top) / scale - above;
    landing = beside ? {left:rnd(width - room / 2 + (night ? 0 : 14)), top:rnd(fieldLevel - 6), beside, room} : {left:rnd(width * .54), top:rnd(appsBottom + 62), beside, room:80};
    pad = Math.max(84, rnd(width * (night ? .235 : .285)) - Math.max(0, rnd((474 - width) * .15)));
    intake = pad + 79;
    moon = {center:rnd(width * .839), top:93, radius:rnd(width * .248)};
    const site = rnd(width * .739);
    goal = {left:site, top:night ? rnd(lunarSurface(site - 19)) - 30 : 45};
    sky = layer(width, canvas.height, () => highSky(width, above));
    if (night) planets(width);
    else sunrise(width);
    tower();
    pier();
    crowd(width);
  }

  return dream(root, height, landscape, (time, width, state, kit) => {
    pen.drawImage(sky, 0, -kit.up);
    kit.back();
    const ship = flight(state), {step, p:progress, win} = state;
    const done = step === 'yours';
    const crossed = done || step === 'try' && win && progress > .54;
    if (!night) hoop(false, crossed);
    const failed = step === 'try' && !win && progress > .57;
    const previous = failed ? range(state.run) : state.run ? range(state.run - 1) : 0;
    if (previous && ship.distance <= previous && !done) {
      const mark = route(previous);
      stroke(mark.left - 3, mark.top - 3, mark.left + 3, mark.top + 3, orange, 2);
      stroke(mark.left - 3, mark.top + 3, mark.left + 3, mark.top - 3, orange, 2);
    }
    for (let index = 1; !done && index < 24; index++) {
      const distance = index / 24, point = route(distance);
      if (distance < .2 || (!night && distance > .9) || Math.abs(previous - distance) < .02) continue;
      const tint = distance <= ship.distance ? (night ? MINT : orange) : (night ? '#7eb9c7' : '#8da3ac');
      fill(point.left - 1, point.top - 1, 2, 2, tint);
    }
    hardware(state, kit);
    const {left, top, angle, zoom} = ship;
    const loaded = state.run > 0 || step === 'try' || step === 'train' && progress > .4;
    const image = done ? 4 : (loaded ? 2 : 0) + ((time + .6) % 3.1 < .12 ? 1 : 0);
    if (night && (done || win && step === 'try' && progress > .78)) {
      puff(goal.left, goal.top + 31, 20, 2, '#627d98');
      if (done) puff(moon.center, moon.top + 2, 12, 2, '#96b6c7');
    }
    pen.save();
    if (left < pad + 32) {
      pen.beginPath();
      pen.rect(0, -kit.up, width, deck + kit.up);
      pen.clip();
    }
    exhaust(ship, time);
    pen.restore();
    canopy(ship);
    stamp(ships[image], left, top, zoom, angle, 51);
    if (step === 'train') glow(pad, deck - 29, 22, '#ffcd4d' + rnd(64 + 60 * Math.sin(progress * 18)).toString(16).padStart(2, '0'));
    if (step === 'try') steam(progress / .28);
    if (!night) hoop(true, crossed);
    if (step === 'try' && win && !night) confetti(goal.left, goal.top, (progress - .55) / .42, 54);
    if (done) {
      const expand = phase(progress, .29, .4);
      const ledge = rnd(Math.min(night ? 21 : 32, landing.room / 2 - 5) * expand);
      const center = landing.left - (night ? 0 : 14);
      if (ledge > 2) {
        puff(center, landing.top + 2, ledge + 2, 5, deep);
        puff(center, landing.top, ledge, 4, teal);
        puff(center, landing.top - 1, ledge - 2, 3, ocean);
      }
      handoff(ship, progress, time);
    }
  });
}

// 包装上的天体与山湖使用独立渐变，避免衣橱横幅、卡背、弹窗互相引用。
function sky(id) {
  let seed = 123;
  function number() { seed = seed * 16807 % 2147483647; return seed / 2147483647; }
  const stars = Array.from({length:78}, () =>
    '<circle cx="' + (number()*240).toFixed(1) + '" cy="' + (number()*156).toFixed(1) +
    '" r="' + (.25+number()*.92).toFixed(2) + '" opacity="' + (.2+number()*.75).toFixed(2) + '"/>').join('');
  return `<svg viewBox="0 0 240 234" width="100%" height="100%" preserveAspectRatio="xMidYMid slice" focusable="false" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="p-air" x2=".22" y2="1">
        <stop stop-color="#101450"/><stop offset=".35" stop-color="#21348b"/><stop offset=".64" stop-color="#7365e4"/>
        <stop offset=".8" stop-color="#ffcdba"/><stop offset="1" stop-color="#474ba9"/>
      </linearGradient>
      <linearGradient id="p-depth" x2=".9" y2=".28"><stop stop-color="#272971"/><stop offset=".6" stop-color="#9181eb"/><stop offset="1" stop-color="#3d3c95"/></linearGradient>
      <linearGradient id="p-shore" x2=".5" y2="1"><stop stop-color="#444bad"/><stop offset="1" stop-color="#10184a"/></linearGradient>
      <linearGradient id="p-water" x2=".05" y2="1"><stop stop-color="#ead8fa"/><stop offset=".22" stop-color="#9084e9"/><stop offset="1" stop-color="#162564"/></linearGradient>
      <linearGradient id="p-foil" x2=".91" y2=".39"><stop stop-color="#c49b5c"/><stop offset=".34" stop-color="#fff8c8"/><stop offset=".7" stop-color="#ffcb88"/><stop offset="1" stop-color="#fffee4"/></linearGradient>
      <radialGradient id="p-halo"><stop stop-color="#fffbd4"/><stop offset=".45" stop-color="#8dfff2" stop-opacity=".44"/><stop offset="1" stop-color="#639bf5" stop-opacity="0"/></radialGradient>
      <radialGradient id="p-globe" cx=".3" cy=".17" r=".87"><stop stop-color="#ffffed"/><stop offset=".23" stop-color="#9cfff4"/><stop offset=".52" stop-color="#75b5ff"/><stop offset=".8" stop-color="#6658df"/><stop offset=".94" stop-color="#d998ff"/><stop offset="1" stop-color="#fff5d7"/></radialGradient>
      <clipPath id="p-crop"><circle r="40"/></clipPath>
      <path id="p-glint" d="M0-9 Q1-1 6 0 Q1 1 0 9 Q-1 1 -6 0 Q-1 -1 0-9Z"/>
    </defs>
    <rect width="240" height="234" fill="url(#p-air)"/>
    <circle cx="120" cy="96" r="97" fill="url(#p-halo)" opacity=".75"/>
    <g fill="#fff8e2">${stars}</g>
    <g fill="none" stroke="#ffebac" stroke-width=".72">
      <path d="M34 174V94A86 86 0 0 1 206 94V177" opacity=".56"/>
      <path d="M39 174V95A81 81 0 0 1 201 95V177" opacity=".32" stroke-dasharray="2 3"/>
      <circle cx="120" cy="91" r="59" opacity=".46"/>
      <path d="M7 7V227H233V7" opacity=".6"/>
      <path d="M12 15V36M12 15H33M228 15V36M228 15H207" opacity=".84"/>
    </g>
    <g fill="url(#p-foil)">
      <use href="#p-glint" transform="translate(58 52) scale(1.3)"/>
      <use href="#p-glint" transform="translate(178 121) scale(.98)"/>
      <use href="#p-glint" transform="translate(200 79) scale(.6)"/>
      <use href="#p-glint" transform="translate(93 139) scale(.5)"/>
      <use href="#p-glint" transform="translate(25 106) scale(.55)"/>
      <use href="#p-glint" transform="translate(120 19) scale(.76)"/>
      <circle cx="189" cy="48" r="2.7"/><circle cx="59" cy="121" r="2.2"/>
    </g>
    <g transform="translate(120 90) rotate(-21)">
      <ellipse rx="77" ry="15" fill="none" stroke="url(#p-foil)" stroke-width="2.4"/>
      <ellipse rx="83" ry="17.8" fill="none" stroke="#ffefde" stroke-width=".75"/>
      <circle r="40" fill="url(#p-globe)" stroke="#fffbd9" stroke-width="1.1"/>
      <g clip-path="url(#p-crop)" fill="none" stroke="#fbffff">
        <path d="M-47-22Q0-7 45-21 M-45-17 Q-4-4 45-16 M-38 21Q0 30 43 16" opacity=".45"/>
        <path d="M-37-30Q0-16 52-30 M-38 6Q7 17 51 4" stroke-width="6.8" opacity=".18"/>
        <ellipse cx="-12" cy="-33" rx="13" ry="4" opacity=".62" fill="white"/>
      </g>
      <path d="M-77 0A77 15 0 0 0 77 0" fill="none" stroke="url(#p-foil)" stroke-width="4.1"/>
      <path d="M-83 0A83 17.8 0 0 0 83 0" fill="none" stroke="white" stroke-width=".9"/>
      <circle cx="65" cy="8" r="5" fill="#ffdeb2"/>
      <circle cx="64" cy="6.5" r="2.3" fill="white"/>
    </g>
    <path fill="url(#p-depth)" d="M0 113L39 146L52 137L86 164L100 158L121 172L157 152L165 156L198 129L236 147L240 145V193H0Z"/>
    <path fill="#e4daff" opacity=".66" d="M33 149L52 137L86 164L51 144L45 152L40 150L27 161Z M165 156L198 129L236 147L210 140L202 142L198 136L189 148L189 143Z"/>
    <path fill="#5151a5" d="M0 128L48 161L65 154L106 177H150L185 157L190 162L240 130V200H0Z"/>
    <rect y="177" width="240" height="57" fill="url(#p-water)"/>
    <path fill="#ffedc6" opacity=".87" d="M91 177H142L112 179L127 180L109 182L141 183L109 185L129 187L124 188L92 189L111 186L99 184L119 183L105 181L110 179Z"/>
    <path fill="url(#p-shore)" d="M0 142L30 165L43 163L88 179L26 184L82 193L104 221H143L185 191L225 186L154 180L195 169L223 148L240 150V234H0Z"/>
    <path d="M0 190Q51 187 90 202C112 211 146 193 169 196T240 184V234H0Z" fill="#141b51" opacity=".94"/>
    <path d="M7 177V227H233V168" stroke="url(#p-foil)" stroke-width=".8" fill="none" opacity=".72"/>
    <g stroke="url(#p-foil)"><path d="M25 211H67 M173 211H215"/></g>
    <text x="122" y="215" text-anchor="middle" font-family="Georgia,serif" font-size="13.5" letter-spacing="4.5" fill="#ffebbd">TRACE</text>
  </svg>`.replaceAll('#p-', '#' + id + '-').replaceAll('id="p-', 'id="' + id + '-');
}

// 所有面与撕条都是独立图层，盒盖后缘与内衬相连。
export function carton(slot) {
  const caseNode = document.createElement('div');
  caseNode.className = 'bx-carton';
  caseNode.innerHTML = `
    <div class="bx-solid">
      <div class="bx-base">
        <div class="bx-print">${sky('bx'+slot)}</div>
        <div class="bx-side"><i>✧</i><span>TRACE</span><b></b></div>
        <div class="bx-inside"></div>
      </div>
      <div class="bx-beam"></div>
      <div class="bx-lid">
        <div class="bx-cap"><i>✦</i></div>
        <div class="bx-lip">✦ <span>芽 迹</span> ✦</div>
        <div class="bx-edge"></div>
        <div class="bx-spine"></div>
      </div>
      <div class="bx-seam"></div>
    </div>`;
  // 装饰图层无需朗读，随后挂载的封条按钮仍可获得焦点。
  for (const face of caseNode.firstElementChild.children) face.setAttribute('aria-hidden','true');
  return caseNode;
}

export function cardBack() {
  return sky('bxback');
}

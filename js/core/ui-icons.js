/* ============================================================================
   مكتبة الرموز ثنائية الطبقة عالية الجودة — جامعتي OS v67
   تصميم sculptural duotone مستوحى من Apple SF Symbols وThings 3 وCraft
   (طبقة تعبئة شفافة + حدود هندسية دقيقة + لمسة نحاسية اختيارية — بلا إيموجي)
============================================================================ */
(function () {
  /* كل رمز يحتوي على: d = عناصر الطبقة المعبأة الشفافة، s = الخطوط الدقيقة */
  var ICONS = {
    /* تنقّل رئيسي */
    home: '<path class="ico-fill" d="M4.5 11.2L12 4.5l7.5 6.7V19a1.8 1.8 0 0 1-1.8 1.8h-3.2v-5.6h-5v5.6H6.3A1.8 1.8 0 0 1 4.5 19z"/><path d="M3 11.2l9-7.8 9 7.8"/><path d="M5 10.6V19a1.8 1.8 0 0 0 1.8 1.8h10.4A1.8 1.8 0 0 0 19 19v-8.4"/><path d="M9.5 20.8v-5.6a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v5.6"/>',
    homeActive: '<path class="ico-solid" d="M12.65 3.6a1 1 0 0 0-1.3 0L3.35 10.6a1 1 0 0 0 .65 1.75H5v7a2 2 0 0 0 2 2h2.8a.7.7 0 0 0 .7-.7V15.5a1.5 1.5 0 0 1 3 0v5.15a.7.7 0 0 0 .7.7H17a2 2 0 0 0 2-2v-7h1a1 1 0 0 0 .65-1.75z"/>',
    subjects: '<path class="ico-fill" d="M5 5.6A2.6 2.6 0 0 1 7.6 3H19a1 1 0 0 1 1 1v13H7.6A2.6 2.6 0 0 0 5 19.6z"/><path d="M5 5.6A2.6 2.6 0 0 1 7.6 3H19a1 1 0 0 1 1 1v16H7.6A2.6 2.6 0 0 1 5 17.4z"/><path d="M5 17.4A2.6 2.6 0 0 1 7.6 14.8H20"/><path d="M9.2 7.5h6.6M9.2 10.8h4.2"/><circle class="ico-accent" cx="16.4" cy="10.8" r="1"/>',
    assistant: '<path class="ico-fill" d="M12 3.2l2.1 5.4L19.5 10.7l-5.4 2.1L12 18.2l-2.1-5.4L4.5 10.7l5.4-2.1z"/><path d="M12 3.2l2.1 5.4L19.5 10.7l-5.4 2.1L12 18.2l-2.1-5.4L4.5 10.7l5.4-2.1z"/><path class="ico-accent" d="M18.6 16.2l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z"/>',
    tools: '<rect class="ico-fill" x="3.5" y="3.5" width="7.2" height="7.2" rx="2.2"/><rect class="ico-fill" x="13.3" y="13.3" width="7.2" height="7.2" rx="2.2"/><rect x="3.5" y="3.5" width="7.2" height="7.2" rx="2.2"/><rect x="13.3" y="3.5" width="7.2" height="7.2" rx="2.2"/><rect x="3.5" y="13.3" width="7.2" height="7.2" rx="2.2"/><rect x="13.3" y="13.3" width="7.2" height="7.2" rx="2.2"/><circle class="ico-accent" cx="16.9" cy="7.1" r="1.1"/>',
    profile: '<circle class="ico-fill" cx="12" cy="8.2" r="3.8"/><path class="ico-fill" d="M5 19.6a7 7 0 0 1 14 0z"/><circle cx="12" cy="8.2" r="3.8"/><path d="M5 19.6a7 7 0 0 1 14 0"/>',

    /* أدوات وإجراءات أساسية */
    tests: '<circle class="ico-fill" cx="12" cy="12" r="8.8"/><circle cx="12" cy="12" r="8.8"/><path d="M8.5 12.2l2.4 2.4 4.8-5"/><circle class="ico-accent" cx="17.8" cy="5.6" r="1.1"/>',
    errors: '<path class="ico-fill" d="M10.4 4.1a1.85 1.85 0 0 1 3.2 0l7.6 13.3a1.85 1.85 0 0 1-1.6 2.8H4.4a1.85 1.85 0 0 1-1.6-2.8z"/><path d="M10.4 4.1a1.85 1.85 0 0 1 3.2 0l7.6 13.3a1.85 1.85 0 0 1-1.6 2.8H4.4a1.85 1.85 0 0 1-1.6-2.8z"/><path d="M12 9.2v4.3"/><circle class="ico-accent" cx="12" cy="16.4" r="1.05"/>',
    oral: '<rect class="ico-fill" x="9" y="3" width="6" height="10.8" rx="3"/><rect x="9" y="3" width="6" height="10.8" rx="3"/><path d="M5.5 10.8a6.5 6.5 0 0 0 13 0M12 17.3V21M8.5 21h7"/>',
    cards: '<rect class="ico-fill" x="3.5" y="7" width="13.5" height="13" rx="2.8"/><rect x="3.5" y="7" width="13.5" height="13" rx="2.8"/><path d="M7.5 4h10.2a2.8 2.8 0 0 1 2.8 2.8V17"/><path d="M7.2 12h6M7.2 15.4h3.8"/>',
    feynman: '<circle class="ico-fill" cx="12" cy="5.2" r="2.6"/><circle class="ico-fill" cx="5.4" cy="18.6" r="2.4"/><circle class="ico-fill" cx="18.6" cy="18.6" r="2.4"/><circle cx="12" cy="5.2" r="2.6"/><circle cx="5.4" cy="18.6" r="2.4"/><circle cx="18.6" cy="18.6" r="2.4"/><path d="M10.8 7.5L6.5 16.3M13.2 7.5l4.3 8.8M7.8 18.6h8.4"/>',
    compare: '<rect class="ico-fill" x="3.5" y="4.5" width="17" height="5.2" rx="1.6"/><rect x="3.5" y="4.5" width="17" height="15" rx="2.4"/><path d="M3.5 9.7h17M12 4.5v15"/><path d="M6.8 14.3h2.2M15 14.3h2.2"/>',
    schedule: '<rect class="ico-fill" x="3.5" y="4.5" width="17" height="4.8" rx="1.6"/><rect x="3.5" y="4.5" width="17" height="15.5" rx="2.6"/><path d="M3.5 9.3h17M9.2 9.3V20M14.8 9.3V20M3.5 14.6h17"/>',
    compass: '<circle class="ico-fill" cx="12" cy="12" r="8.8"/><circle cx="12" cy="12" r="8.8"/><polygon class="ico-accent-stroke" points="16.2 7.8 14.1 14.1 7.8 16.2 9.9 9.9 16.2 7.8"/><circle cx="12" cy="12" r="1"/>',
    life: '<rect class="ico-fill" x="3.5" y="5" width="17" height="4.5" rx="1.4"/><rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M8 3v4M16 3v4M3.5 9.5h17M8.5 14h2.5M13.5 14h2M8.5 17.2h5"/>',
    hw: '<path class="ico-fill" d="M6 5h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z"/><path d="M9 4.5H7a2 2 0 0 0-2 2V19a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V6.5a2 2 0 0 0-2-2h-2"/><rect x="9" y="3" width="6" height="3.6" rx="1"/><path d="M8.8 12h6.4M8.8 15.6h4.2"/>',
    prog: '<circle class="ico-fill" cx="12" cy="9.2" r="5.8"/><circle cx="12" cy="9.2" r="5.8"/><path d="M8.6 14.1L7.3 21l4.7-2.6 4.7 2.6-1.3-6.9"/><circle class="ico-accent" cx="12" cy="9.2" r="1.4"/>',
    gpa: '<path class="ico-fill" d="M12 4.5l9.5 4.8L12 14.1 2.5 9.3z"/><path d="M12 4.5l9.5 4.8L12 14.1 2.5 9.3z"/><path d="M6.2 11.4v4.6c0 1.6 2.6 3 5.8 3s5.8-1.4 5.8-3v-4.6M21.5 9.3v5.4"/>',
    search: '<circle class="ico-fill" cx="11" cy="11" r="6.8"/><circle cx="11" cy="11" r="6.8"/><path d="M19.8 19.8l-3.7-3.7"/>',
    campus: '<path class="ico-fill" d="M3.5 9.8L12 4l8.5 5.8z"/><path d="M3.5 9.8L12 4l8.5 5.8M5.8 9.8v8.4M9.9 9.8v8.4M14.1 9.8v8.4M18.2 9.8v8.4M3.5 18.8h17"/>',
    pdf: '<path class="ico-fill" d="M14 2.8H7a2.2 2.2 0 0 0-2.2 2.2v14A2.2 2.2 0 0 0 7 21.2h10a2.2 2.2 0 0 0 2.2-2.2V8z"/><path d="M14 2.8H7a2.2 2.2 0 0 0-2.2 2.2v14A2.2 2.2 0 0 0 7 21.2h10a2.2 2.2 0 0 0 2.2-2.2V8z"/><path d="M14 2.8V8h5.2M8.5 13h7M8.5 16.5h4.5"/>',
    refs: '<path class="ico-fill" d="M4.5 19A2.5 2.5 0 0 1 7 16.5h12.5V3H7A2.5 2.5 0 0 0 4.5 5.5z"/><path d="M4.5 19A2.5 2.5 0 0 1 7 16.5h12.5M7 3h12.5v18H7A2.5 2.5 0 0 1 4.5 18.5v-13A2.5 2.5 0 0 1 7 3z"/>',
    wiki: '<circle class="ico-fill" cx="12" cy="12" r="8.8"/><circle cx="12" cy="12" r="8.8"/><path d="M3.4 12h17.2M12 3.2a13.2 13.2 0 0 1 0 17.6M12 3.2a13.2 13.2 0 0 0 0 17.6"/>',
    timer: '<circle class="ico-fill" cx="12" cy="13.2" r="7.6"/><circle cx="12" cy="13.2" r="7.6"/><path d="M12 9.4v4l2.7 1.6M9.5 3h5M18 6l1.5 1.5"/>',
    alarm: '<circle class="ico-fill" cx="12" cy="13" r="7.6"/><circle cx="12" cy="13" r="7.6"/><path d="M12 9.2v4.1l2.4 1.9M5.2 3.5L2.6 6.2M18.8 3.5l2.6 2.7"/>',
    calc: '<rect class="ico-fill" x="4.5" y="2.8" width="15" height="18.4" rx="2.6"/><rect x="4.5" y="2.8" width="15" height="18.4" rx="2.6"/><path d="M8.2 6.8h7.6M8.5 11.4h1.4M14.1 11.4h1.4M8.5 14.8h1.4M14.1 14.8h1.4M8.5 18h7"/>',
    ai: '<path class="ico-fill" d="M12 3.2l2.1 5.4L19.5 10.7l-5.4 2.1L12 18.2l-2.1-5.4L4.5 10.7l5.4-2.1z"/><path d="M12 3.2l2.1 5.4L19.5 10.7l-5.4 2.1L12 18.2l-2.1-5.4L4.5 10.7l5.4-2.1z"/><path class="ico-accent" d="M18.8 16l.7 1.9 1.9.7-1.9.7-.7 1.9-.7-1.9-1.9-.7 1.9-.7z"/>',
    /* إجراءات وأزرار تحكم عالية الجودة */
    headphones: '<path class="ico-fill" d="M19.5 15.2h-1.8a1.4 1.4 0 0 0-1.4 1.4v3a1.4 1.4 0 0 0 1.4 1.4h1.4a1.8 1.8 0 0 0 1.8-1.8v-2.6a1.4 1.4 0 0 0-1.4-1.4zM6.3 15.2H4.5a1.4 1.4 0 0 0-1.4 1.4v2.6A1.8 1.8 0 0 0 4.9 21h1.4a1.4 1.4 0 0 0 1.4-1.4v-3a1.4 1.4 0 0 0-1.4-1.4z"/><path d="M3.1 17v-5a8.9 8.9 0 0 1 17.8 0v5"/><path d="M20.9 16.5v2.7a1.8 1.8 0 0 1-1.8 1.8h-1.2a1.4 1.4 0 0 1-1.4-1.4v-3a1.4 1.4 0 0 1 1.4-1.4h3zM3.1 16.5v2.7A1.8 1.8 0 0 0 4.9 21h1.2a1.4 1.4 0 0 0 1.4-1.4v-3a1.4 1.4 0 0 0-1.4-1.4h-3z"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    play: '<polygon class="ico-solid" points="7 5 19.5 12 7 19 7 5"/>',
    trash: '<path class="ico-fill" d="M6.5 7h11l-.9 12.2a1.8 1.8 0 0 1-1.8 1.6H9.2a1.8 1.8 0 0 1-1.8-1.6z"/><path d="M4.5 7h15M9.2 7V4.5a1 1 0 0 1 1-1h3.6a1 1 0 0 1 1 1V7M6.5 7l.9 12.2a1.8 1.8 0 0 0 1.8 1.6h5.6a1.8 1.8 0 0 0 1.8-1.6L17.5 7M10.2 11v5.6M13.8 11v5.6"/>',
    pen: '<path class="ico-fill" d="M4.5 19.5h3.8L18.8 9 15 5.2 4.5 15.7z"/><path d="M4.5 19.5h3.8L18.8 9 15 5.2 4.5 15.7zM12.6 7.6l3.8 3.8"/>',
    close: '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>',
    download: '<path d="M12 4v11.5M7.5 11.2L12 15.7l4.5-4.5M4.5 19.5h15"/>',
    upload: '<path d="M12 15.5V4M7.5 8.5L12 4l4.5 4.5M4.5 19.5h15"/>',
    mic: '<rect class="ico-fill" x="9" y="3" width="6" height="10.5" rx="3"/><rect x="9" y="3" width="6" height="10.5" rx="3"/><path d="M5.5 10.5a6.5 6.5 0 0 0 13 0M12 17v4M8.5 21h7"/>',
    speaker: '<path class="ico-fill" d="M11 5.5L6.5 9.2H3.8a1 1 0 0 0-1 1v3.6a1 1 0 0 0 1 1h2.7L11 18.5z"/><path d="M11 5.5L6.5 9.2H3.8a1 1 0 0 0-1 1v3.6a1 1 0 0 0 1 1h2.7L11 18.5zM15.2 8.8a4.5 4.5 0 0 1 0 6.4M17.8 6.2a8 8 0 0 1 0 11.6"/>',
    stop: '<rect class="ico-solid" x="6.5" y="6.5" width="11" height="11" rx="2.4"/>',
    cloud: '<path class="ico-fill" d="M7.2 18.5h10.2a4 4 0 0 0 .8-7.9A5.6 5.6 0 0 0 7.4 9.1a3.8 3.8 0 0 0-.2 9.4z"/><path d="M7.2 18.5h10.2a4 4 0 0 0 .8-7.9A5.6 5.6 0 0 0 7.4 9.1a3.8 3.8 0 0 0-.2 9.4z"/>',
    key: '<circle class="ico-fill" cx="8.2" cy="14.2" r="4"/><circle cx="8.2" cy="14.2" r="4"/><path d="M11 11.4l8.8-8.8M16.2 6.2l2.6 2.6M13.6 8.8l2 2"/>',
    refresh: '<path d="M20 11a8 8 0 1 0-2.3 5.7M20 6v5h-5"/>',
    logout: '<path d="M14.5 4.5H18a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2h-3.5M10 16.5L5.5 12 10 7.5M5.5 12h9.5"/>',
    power: '<path d="M12 3.5v8M7.2 6.4a7.6 7.6 0 1 0 9.6 0"/>',
    sun: '<circle class="ico-fill" cx="12" cy="12" r="4.2"/><circle cx="12" cy="12" r="4.2"/><path d="M12 2.8v2.2M12 19v2.2M2.8 12H5M19 12h2.2M5.5 5.5l1.5 1.5M17 17l1.5 1.5M18.5 5.5L17 7M7 17l-1.5 1.5"/>',
    moon: '<path class="ico-fill" d="M20.2 14.5A8.2 8.2 0 0 1 9.5 3.8a8.4 8.4 0 1 0 10.7 10.7z"/><path d="M20.2 14.5A8.2 8.2 0 0 1 9.5 3.8a8.4 8.4 0 1 0 10.7 10.7z"/>',
    shield: '<path class="ico-fill" d="M12 3l7.2 3v6c0 4.5-3 7.9-7.2 9.2-4.2-1.3-7.2-4.7-7.2-9.2V6z"/><path d="M12 3l7.2 3v6c0 4.5-3 7.9-7.2 9.2-4.2-1.3-7.2-4.7-7.2-9.2V6z"/><path d="M9.2 12l2 2 3.8-4"/>',
    archive: '<rect class="ico-fill" x="3.5" y="4.5" width="17" height="4.2" rx="1.4"/><rect x="3.5" y="4.5" width="17" height="4.2" rx="1.4"/><path d="M5 8.7v9.5A2 2 0 0 0 7 20.2h10a2 2 0 0 0 2-2V8.7M9.6 13h4.8"/>',
    broom: '<path class="ico-fill" d="M5 19.5l3.5-8.2 7.2 3.2-2 5z"/><path d="M17.5 4.2L12 13M8.5 11.3L5 19.5h8.7l2-5z"/>',
    check: '<path d="M5 12.6l4.6 4.6L19 7.8"/>',
    send: '<path d="M12 19V5M6.5 10.5L12 5l5.5 5.5"/>',
    copy: '<rect class="ico-fill" x="8.5" y="8.5" width="11" height="11" rx="2.4"/><rect x="8.5" y="8.5" width="11" height="11" rx="2.4"/><path d="M15.5 8.5V6.6a2.1 2.1 0 0 0-2.1-2.1H6.6a2.1 2.1 0 0 0-2.1 2.1v6.8a2.1 2.1 0 0 0 2.1 2.1h1.9"/>'
  };

  window.uiIcon = function (name, size, extraCls) {
    var sz = size || 20;
    var body = ICONS[name] || ICONS.subjects;
    return '<svg class="ui-ico' + (extraCls ? ' ' + extraCls : '') + '" viewBox="0 0 24 24" width="' + sz + '" height="' + sz + '" aria-hidden="true">' + body + '</svg>';
  };

  window.UI_ICON_NAMES = Object.keys(ICONS);
})();

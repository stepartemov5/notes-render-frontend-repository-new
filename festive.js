const KEY = 'startNotes.festive';
const COLORS = ['#e2504a', '#fbd438', '#55b96b', '#6b8dff'];
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

function inSeason(date = new Date()) {
    const month = date.getMonth();
    const day = date.getDate();
    return month === 11 || (month === 0 && day <= 14);
}

function readEnabled() {
    try {
        return localStorage.getItem(KEY) !== 'false';
    }
    catch (error) {
        return true;
    }
}

function writeEnabled(value) {
    try {
        localStorage.setItem(KEY, String(value));
    }
    catch (error) { }
}

const garlands = [];

function fillGarland(garland) {
    const width = garland.parentElement ? garland.parentElement.clientWidth : 0;
    const count = Math.max(8, Math.round(width / 26));

    if (garland.childElementCount === count) {
        return;
    }

    garland.textContent = '';

    for (let i = 0; i < count; i++) {
        const bulb = document.createElement('i');
        bulb.style.setProperty('--bulb', COLORS[i % COLORS.length]);
        bulb.style.setProperty('--delay', `${-((i * 0.37) % 2.4).toFixed(2)}s`);
        garland.appendChild(bulb);
    }
}

const garlandObserver = 'ResizeObserver' in window
    ? new ResizeObserver(entries => entries.forEach(entry => {
        const garland = entry.target.querySelector(':scope > .festive-garland');
        if (garland) {
            fillGarland(garland);
        }
    }))
    : null;

function addGarlands() {
    ['.sidebar-shell', '.welcome-header'].forEach(selector => {
        const host = document.querySelector(selector);

        if (!host || host.querySelector(':scope > .festive-garland')) {
            return;
        }

        const garland = document.createElement('div');
        garland.className = 'festive-garland';
        garland.setAttribute('aria-hidden', 'true');
        host.prepend(garland);
        fillGarland(garland);
        garlands.push(garland);

        if (garlandObserver) {
            garlandObserver.observe(host);
        }
    });
}

function removeGarlands() {
    if (garlandObserver) {
        garlandObserver.disconnect();
    }

    garlands.splice(0).forEach(garland => garland.remove());
}

const hats = [];

function addHats() {
    ['.brand-icon', '.welcome-brand-icon'].forEach(selector => {
        const logo = document.querySelector(selector);

        if (!logo || !logo.parentElement || logo.parentElement.querySelector(':scope > .festive-hat')) {
            return;
        }

        const hat = document.createElement('span');
        hat.className = 'festive-hat';
        hat.setAttribute('aria-hidden', 'true');
        logo.after(hat);
        hats.push(hat);
    });
}

function removeHats() {
    hats.splice(0).forEach(hat => hat.remove());
}

let snow = null;
let quietTimer = 0;

function addSnow() {
    if (snow || reducedMotion.matches) {
        return;
    }

    snow = document.createElement('div');
    snow.className = 'festive-snow';
    snow.setAttribute('aria-hidden', 'true');

    const count = window.innerWidth < 760 ? 14 : 26;

    for (let i = 0; i < count; i++) {
        const flake = document.createElement('i');
        const size = 2 + Math.random() * 3;
        const duration = 10 + Math.random() * 10;

        flake.className = `sway-${i % 3}`;
        flake.style.left = `${(Math.random() * 100).toFixed(2)}%`;
        flake.style.width = `${size.toFixed(1)}px`;
        flake.style.height = `${size.toFixed(1)}px`;
        flake.style.opacity = (0.35 + Math.random() * 0.5).toFixed(2);
        flake.style.animationDuration = `${duration.toFixed(1)}s`;
        flake.style.animationDelay = `${(-Math.random() * duration).toFixed(1)}s`;
        snow.appendChild(flake);
    }

    document.body.appendChild(snow);
}

function removeSnow() {
    if (snow) {
        snow.remove();
        snow = null;
    }
}

function quietWhileTyping(event) {
    if (!snow) {
        return;
    }

    const target = event.target;
    const typing = target && (target.isContentEditable || target.tagName === 'INPUT' || target.tagName === 'TEXTAREA');

    if (!typing) {
        return;
    }

    snow.classList.add('quiet');
    clearTimeout(quietTimer);
    quietTimer = setTimeout(() => snow && snow.classList.remove('quiet'), 2500);
}

let enabled = readEnabled();

function apply() {
    const on = enabled && inSeason();
    document.body.classList.toggle('festive', on);

    if (on) {
        addGarlands();
        addHats();
        if (reducedMotion.matches) {
            removeSnow();
        }
        else {
            addSnow();
        }
    }
    else {
        removeGarlands();
        removeHats();
        removeSnow();
    }

    const toggle = document.getElementById('festiveToggle');

    if (toggle) {
        toggle.classList.toggle('active', enabled);
        toggle.setAttribute('aria-pressed', String(enabled));
    }
}

function init() {
    if (!inSeason()) {
        return;
    }

    const setting = document.getElementById('festiveSetting');
    const toggle = document.getElementById('festiveToggle');

    if (setting) {
        setting.hidden = false;
    }

    if (toggle) {
        toggle.addEventListener('click', () => {
            enabled = !enabled;
            writeEnabled(enabled);
            apply();
        });
    }

    document.addEventListener('keydown', quietWhileTyping, true);
    reducedMotion.addEventListener('change', apply);

    apply();
}

init();

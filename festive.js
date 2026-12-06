const today = new Date();
const month = today.getMonth();

if (month === 11 || (month === 0 && today.getDate() <= 14)) {
    document.body.classList.add('festive');

    ['.brand-icon', '.welcome-brand-icon'].forEach(selector => {
        const logo = document.querySelector(selector);

        if (!logo || !logo.parentElement || logo.parentElement.querySelector(':scope > .festive-hat')) {
            return;
        }

        const hat = document.createElement('span');
        hat.className = 'festive-hat';
        hat.setAttribute('aria-hidden', 'true');
        logo.after(hat);
    });
}

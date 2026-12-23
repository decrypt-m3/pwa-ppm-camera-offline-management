/* Shared application dialogs. */

function showAppDialog({
    title = "Please confirm",
    message = "",
    inputValue = null,
    inputPlaceholder = "",
    buttons = [],
    dismissible = true
}) {
    return new Promise((resolve) => {
        const dialog = document.createElement("dialog");
        dialog.className = "app-dialog";
        dialog.setAttribute("aria-label", title);
        const inputMarkup =
            inputValue === null
                ? ""
                : `<input class="app-dialog-input" type="text" value="${escapeHtml(String(inputValue))}" placeholder="${escapeHtml(inputPlaceholder)}">`;
        dialog.innerHTML = `
            <div class="app-dialog-content">
                <h2>${escapeHtml(title)}</h2>
                <p>${escapeHtml(message).replace(/\n/g, "<br>")}</p>
                ${inputMarkup}
                <div class="app-dialog-actions">
                    ${buttons.map((button, index) => `<button type="button" class="${button.className || "soft"}" data-dialog-choice="${index}">${escapeHtml(button.label)}</button>`).join("")}
                </div>
            </div>`;
        const input = dialog.querySelector(".app-dialog-input");
        let finished = false;
        const finish = (value) => {
            if (finished) return;
            finished = true;
            if (dialog.open) dialog.close();
            dialog.remove();
            resolve(value);
        };
        dialog.querySelectorAll("[data-dialog-choice]").forEach((button) => {
            button.addEventListener("click", () => {
                const index = Number(button.dataset.dialogChoice);
                finish({ value: buttons[index].value, input: input ? input.value : null });
            });
        });
        dialog.addEventListener("cancel", (event) => {
            event.preventDefault();
            if (dismissible) finish(null);
        });
        dialog.addEventListener("click", (event) => {
            if (dismissible && event.target === dialog) {
                const bounds = dialog.getBoundingClientRect();
                if (event.clientX < bounds.left || event.clientX > bounds.right ||
                    event.clientY < bounds.top || event.clientY > bounds.bottom) finish(null);
            }
        });
        document.body.appendChild(dialog);
        dialog.showModal();
        if (input) {
            input.focus();
            input.select();
        } else dialog.querySelector("button")?.focus();
    });
}

async function appConfirm(message, title = "Please confirm") {
    const result = await showAppDialog({
        title,
        message,
        buttons: [
            { label: "No", value: false, className: "soft" },
            { label: "Yes", value: true, className: "primary" }
        ]
    });
    return result?.value === true;
}

async function appYesNo(message, title = "Please confirm") {
    const result = await showAppDialog({
        title,
        message,
        buttons: [
            { label: "Yes", value: true, className: "primary" },
            { label: "No", value: false, className: "soft" }
        ]
    });
    return result ? result.value : null;
}

async function appPrompt(message, initialValue = "", title = "Enter details") {
    const result = await showAppDialog({
        title,
        message,
        inputValue: initialValue,
        buttons: [
            { label: "Cancel", value: null, className: "soft" },
            { label: "Save", value: true, className: "primary" }
        ]
    });
    return result?.value === true ? result.input : null;
}

async function appAlert(message, title = "Notice") {
    await showAppDialog({
        title,
        message,
        buttons: [{ label: "OK", value: true, className: "primary" }]
    });
}

async function appError(message, title = "Error") {
    await showAppDialog({
        title,
        message,
        dismissible: false,
        buttons: [{ label: "OK", value: true, className: "primary" }]
    });
}

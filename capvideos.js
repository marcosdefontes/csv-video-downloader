(async () => {
    const sleep = (ms) => new Promise(r => setTimeout(r, ms));

    async function waitFor(fn, { timeout = 10000, interval = 120 } = {}) {
        const start = Date.now();
        while (Date.now() - start < timeout) {
            try {
                const v = fn();
                if (v) return v;
            } catch (_) { }
            await sleep(interval);
        }
        return null;
    }

    function getLessonMeta(lessonEl) {
        const titleBox = lessonEl.querySelector(".LessonCollapseHeader-title");
        const h2 = titleBox?.querySelector("h2");
        const p = titleBox?.querySelector("p");
        return {
            lessonTitle: (h2?.textContent || "").trim(),
            lessonDesc: (p?.textContent || "").trim(),
        };
    }

    //  agora busca o 720p DENTRO do card (lessonEl)
    async function get720pHref(lessonEl) {
        // É o segundo elemento do tipo Collapse
        const box = Array.from(lessonEl.querySelectorAll('.Collapse'))[1]
        const isBoxOpened = box.classList.contains('isOpened')
        if (!isBoxOpened) {
            box.querySelector('strong').click()
            sleep(500)
        }
        // É o primeiro elemento Button
        const videoButton = Array.from(box.querySelectorAll('a.Button'))[0]

        if (!videoButton) {
            console.warn("Botão de download não encontrado")
            return null
        }

        return videoButton?.href || null;
    }

    const lessons = [...document.querySelectorAll(".LessonList-item")];
    const results = [];

    for (let i = 0; i < lessons.length; i++) {
        const lessonEl = lessons[i];
        const { lessonTitle, lessonDesc } = getLessonMeta(lessonEl);

        // clica para carregar a aula
        lessonEl.querySelector(".LessonCollapseHeader-title")?.click();

        // aguarda a playlist aparecer (até 10s)
        const playlist = await waitFor(
            () => lessonEl.querySelector(".LessonVideos-playlist"),
            { timeout: 10000, interval: 120 }
        );

        if (!playlist) {
            console.warn(`(SEM VÍDEOS) ${lessonTitle} - ${lessonDesc}`);
            continue;
        }

        const videoLinks = [...lessonEl.querySelectorAll(".ListVideos-items-video a.VideoItem")];

        if (!videoLinks.length) {
            console.warn(`(PLAYLIST SEM ITENS) ${lessonTitle} - ${lessonDesc}`);
            continue;
        }

        for (let j = 0; j < videoLinks.length; j++) {
            const videoA = videoLinks[j];

            const index = (videoA.querySelector(".VideoItem-info-index")?.textContent || "").trim();
            const title = (videoA.querySelector(".VideoItem-info-title")?.textContent || "").trim();

            videoA.click();

            // espera fixa de 2 segundos
            await sleep(2000);

            // ✅ pega o 720p dentro do card atual
            const url720p = await get720pHref(lessonEl) || "";

            results.push({
                aula: lessonTitle || `Aula ${i + 1}`,
                descricao: lessonDesc,
                video: index || `Vídeo ${j + 1}`,
                titulo_video: title,
                url_720p: url720p,
            });

            if (url720p) {
                console.log("OK:", lessonTitle, "-", index, "-", title, "=>", url720p);
            } else {
                console.warn("SEM 720p:", lessonTitle, "-", index, "-", title);
            }
        }

    }

    console.table(results);

    // CSV com ; (apenas logado no console)
    const csv = [
        "aula;descricao;video;titulo_video;url_720p",
        ...results.map(r =>
            [r.aula, r.descricao, r.video, r.titulo_video, r.url_720p]
                .map(v => `"${String(v ?? "").replaceAll('"', '""')}"`)
                .join(";")
        )
    ].join("\n");

    console.log("CSV (copie do console):\n", csv);
})();

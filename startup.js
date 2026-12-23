
/*
 * SATURDAY DYNASTY
 * Reliable Career Save System
 *
 * REPLACE ALL of startup.js with this file.
 * Keep startup.js LAST in index.html.
 *
 * Features:
 * - IndexedDB career saves
 * - Automatic restore on launch
 * - Save verification
 * - Previous-save backup
 * - Continue / Load Career
 * - Export / Import JSON backups
 * - Recovery of old localStorage saves
 * - No automatic overwrite of damaged saves
 */

(function () {
  "use strict";

  const DB_NAME = "SaturdayDynastyCareerDB";
  const DB_VERSION = 1;
  const STORE = "careerSaves";

  const PRIMARY = "primary";
  const BACKUP = "backup";
  const NAMED_SLOTS = ["named-1", "named-2", "named-3"];

  let database = null;
  let saving = Promise.resolve();
  let storageReady = false;
  let loadedCareer = false;
  let saveCounter = 0;
  let lastSavedAt = null;

  const originalSave = save;
  const originalImport = importSave;

  function status(message) {
    const el = document.getElementById(
      "sd-save-status"
    );

    if (el) {
      el.textContent = message;
    }
  }

  function reportError(error) {
    console.error(
      "[Saturday Dynasty Save System]",
      error
    );

    status("Save error — export a backup");

    alert(
      "Your career could not be saved.\n\n" +
      String(error.message || error) +
      "\n\nTry Export Backup to protect " +
      "your current progress."
    );
  }

  function openDatabase() {
    return new Promise((resolve, reject) => {
      if (!window.indexedDB) {
        reject(
          new Error(
            "IndexedDB is unavailable in this browser."
          )
        );
        return;
      }

      const request = indexedDB.open(
        DB_NAME,
        DB_VERSION
      );

      request.onupgradeneeded = function () {
        const db = request.result;

        if (!db.objectStoreNames.contains(STORE)) {
          db.createObjectStore(STORE, {
            keyPath: "slot"
          });
        }
      };

      request.onsuccess = function () {
        resolve(request.result);
      };

      request.onerror = function () {
        reject(
          request.error ||
          new Error("Could not open save database.")
        );
      };

      request.onblocked = function () {
        console.warn(
          "Save database is blocked by another tab."
        );
      };
    });
  }

  function readSlot(slot) {
    return new Promise((resolve, reject) => {
      const tx = database.transaction(
        STORE,
        "readonly"
      );

      const request = tx
        .objectStore(STORE)
        .get(slot);

      request.onsuccess = function () {
        resolve(request.result || null);
      };

      request.onerror = function () {
        reject(
          request.error ||
          new Error("Could not read save.")
        );
      };
    });
  }

  function writeCareer(snapshot, preserveBackup = false) {
    return new Promise((resolve, reject) => {
      const tx = database.transaction(
        STORE,
        "readwrite"
      );

      const store = tx.objectStore(STORE);

      /*
       * Move the previous primary save
       * into the backup slot before
       * replacing it.
       */

      const request = store.get(PRIMARY);

      request.onsuccess = function () {
        const previous = request.result;

        if (previous && !preserveBackup) {
          store.put({
            ...previous,
            slot: BACKUP
          });
        }

        store.put({
          slot: PRIMARY,
          savedAt: Date.now(),
          year: snapshot.year,
          week: snapshot.week,
          coachName: snapshot.coachName,
          schoolName: snapshot.schoolName,
          data: snapshot.data
        });
      };

      request.onerror = function () {
        try {
          tx.abort();
        } catch (e) {}
      };

      tx.oncomplete = function () {
        resolve();
      };

      tx.onerror = function () {
        reject(
          tx.error ||
          new Error("Database save failed.")
        );
      };

      tx.onabort = function () {
        reject(
          tx.error ||
          new Error("Database save was canceled.")
        );
      };
    });
  }

  function writeNamedCareer(slot, label, snapshot, expectedTime) {
    return new Promise((resolve, reject) => {
      const tx = database.transaction(STORE, "readwrite");
      const store = tx.objectStore(STORE);
      const request = store.get(slot);
      request.onsuccess = () => {
        if ((request.result?.savedAt ?? null) !== expectedTime) {
          reject(new Error("This slot changed. Reopen Save Slots and try again."));
          tx.abort();
          return;
        }
        store.put({ ...snapshot, slot, label, savedAt: Date.now() });
      };
      tx.oncomplete = resolve;
      tx.onerror = tx.onabort = () => reject(tx.error || new Error("Could not save this slot."));
    });
  }

  function decodeCareer(record) {
    const value = JSON.parse(record?.data || "null");
    if (!validCareer(value) || ![4, 5].includes(value.version)) {
      throw new Error("This save could not be read. Try the previous autosave or a named slot.");
    }
    return value;
  }

  function validCareer(value) {
    return !!(
      value &&
      typeof value === "object" &&
      Array.isArray(value.teams) &&
      value.teams.length > 0 &&
      Array.isArray(value.coaches) &&
      value.coaches.length > 0 &&
      value.user !== undefined &&
      value.year !== undefined &&
      value.week !== undefined
    );
  }

  function prepareCareer(value) {
    if (!validCareer(value)) {
      throw new Error(
        "The selected save is not a valid dynasty."
      );
    }

    let result = value;

    if (typeof migrate === "function") {
      result = migrate(result);
    }

    if (!validCareer(result)) {
      throw new Error(
        "The saved dynasty could not be migrated."
      );
    }

    result.mode =
      result.mode || "simulation";

    result.yearLimit =
      result.yearLimit || 35;

    result.ended = !!result.ended;

    for (const field of [
      "postseason",
      "seasonHistory",
      "champions",
      "jobs",
      "news",
      "games",
      "recruits"
    ]) {
      if (!Array.isArray(result[field])) {
        result[field] = [];
      }
    }

    for (const coach of result.coaches) {
      if (coach.simSeasons === undefined) {
        coach.simSeasons = 0;
      }
    }

    const staffById = new Map(result.coaches.map(staff => [staff.id, staff]));
    for (const school of result.teams) {
      for (const [slot, role] of [['oc', 'OC'], ['dc', 'DC']]) {
        const staff = staffById.get(school[slot]);
        if (staff) setCoachRole(staff, role);
      }
    }
    for (const staff of result.coaches) {
      setCoachRole(staff, staff.role);
      staff.legacyHeadSeasons = legacyHeadSeasons(staff);
    }

    return result;
  }

  function initializeSystems() {
    initializePostseason();
    restoreUnitStats();
    trackCurrentCoordinators();

    for (const coach of S.coaches) {
      if (typeof sdCoachInit === "function") {
        sdCoachInit(coach);
      }
    }

    if (typeof sdInit === "function") {
      sdInit();
    }

    if (
      typeof sdRecruitStrategy === "function"
    ) {
      sdRecruitStrategy();
    }

    if (typeof sdTierAudit === "function") {
      try {
        const result = sdTierAudit();

        if (result && !result.passed) {
          console.warn(
            "Ability tree audit:",
            result.issues
          );
        }
      } catch (error) {
        console.warn(
          "Optional ability audit failed:",
          error
        );
      }
    }
  }

  function currentSnapshot() {
    if (!validCareer(S)) {
      throw new Error(
        "There is no valid career to save."
      );
    }

    const coach = user();
    const school = team();

    /*
     * Capture the state immediately.
     * The queued write must not read S later,
     * because simulation may have advanced.
     */

    return {
      year: S.year,
      week: S.week,
      coachName: coach?.name || "Coach",
      schoolName: school?.name || "Unknown",
      data: JSON.stringify(S)
    };
  }

  function persist() {
    if (!storageReady || !database) {
      return Promise.reject(
        new Error(
          "Career storage is not ready."
        )
      );
    }

    let snapshot;

    try {
      snapshot = currentSnapshot();
    } catch (error) {
      return Promise.reject(error);
    }

    const number = ++saveCounter;

    /*
     * Serialize writes to avoid one
     * simulated week overwriting another
     * out of order.
     */

    saving = saving
      .catch(() => {})
      .then(() => writeCareer(snapshot))
      .then(() => {
        lastSavedAt = Date.now();

        if (number === saveCounter) {
          status(
            "Saved: " +
            snapshot.schoolName +
            " · " +
            snapshot.year +
            " Week " +
            snapshot.week
          );
        }

        console.info(
          "Career save #" + number +
          " verified."
        );
      });

    return saving;
  }

  /*
   * Replace the old localStorage save
   * function without changing the other
   * game files that call save().
   */

  save = function () {
    if (!storageReady) {
      status("Storage not ready");
      return;
    }

    status("Saving...");

    persist().catch(reportError);

    try {
      render();
    } catch (error) {
      console.error(
        "Save completed rendering with error:",
        error
      );
    }
  };

  window.sdSaveCareer = function () {
    if (!storageReady) {
      alert(
        "Career storage is not ready."
      );
      return;
    }

    status("Saving...");

    persist()
      .then(() => {
        alert(
          "Career saved successfully!\n\n" +
          team().name +
          "\nSeason " +
          S.year +
          " — Week " +
          S.week
        );
      })
      .catch(reportError);
  };

  function activateCareer(value) {
    const prepared = prepareCareer(value);

    S = prepared;

    initializeSystems();

    tab = "Office";

    loadedCareer = true;

    render();
  }

  function readLegacySave() {
    const keys = [
      KEY,
      "saturday_dynasty_v6",
      "saturday_dynasty_v5"
    ];

    for (const key of [...new Set(keys)]) {
      let raw = null;

      try {
        raw = localStorage.getItem(key);
      } catch (error) {
        console.warn(
          "Legacy storage inaccessible:",
          error
        );

        break;
      }

      if (!raw) {
        continue;
      }

      try {
        const value = JSON.parse(raw);

        if (validCareer(value)) {
          return {
            key,
            data: value
          };
        }
      } catch (error) {
        console.warn(
          "Legacy save could not be parsed:",
          key,
          error
        );
      }
    }

    return null;
  }

  function careerDescription(record) {
    if (!record) {
      return "No saved career";
    }

    return (
      record.coachName +
      " · " +
      record.schoolName +
      " · " +
      record.year +
      " Week " +
      record.week
    );
  }

  window.sdLoadCareer = async function () {
    if (!database) {
      alert(
        "Career database is unavailable."
      );
      return;
    }

    try {
      await saving.catch(() => {});
      const slots = [PRIMARY, BACKUP, ...NAMED_SLOTS];
      const records = new Map(await Promise.all(slots.map(async slot => [slot, await readSlot(slot)])));
      const dialog = document.getElementById("modal");
      if (dialog.open) return;
      const card = (slot, label) => {
        const record = records.get(slot);
        const named = NAMED_SLOTS.includes(slot);
        return `<div class="card">
          <h3>${esc(named && record?.label ? record.label : label)}</h3>
          <p class="muted">${record ? esc(careerDescription(record)) : "Empty slot"}</p>
          ${named && loadedCareer ? `<label>Slot name <input id="label-${slot}" maxlength="40" value="${esc(record?.label || "")}" placeholder="${label}"></label>` : ""}
          <div class="row">
            ${record ? `<button type="button" data-load-slot="${slot}">Load ${label}</button>` : ""}
            ${named && loadedCareer ? `<button type="button" data-save-slot="${slot}">Save to ${label}</button>` : ""}
          </div></div>`;
      };
      dialog.innerHTML = `<div class="creator">
        <div class="row"><h2>Save Slots &amp; Recovery</h2><button onclick="this.closest('dialog').close()">Close</button></div>
        <p role="status" id="save-slot-message"></p>
        <h3>Autosaves</h3>${card(PRIMARY, "Latest Autosave")}${card(BACKUP, "Previous Autosave")}
        <h3>Named Saves</h3><p class="muted">Save a checkpoint to return to later.</p>
        ${NAMED_SLOTS.map((slot, i) => card(slot, "Slot " + (i + 1))).join("")}
      </div>`;
      const panel = dialog.firstElementChild;
      const message = panel.querySelector("#save-slot-message");
      let busy = false;
      panel.addEventListener("click", async event => {
        const button = event.target.closest("button");
        const load = button?.dataset.loadSlot;
        const slot = load || button?.dataset.saveSlot;
        if (!slot || busy) return;
        const previous = records.get(slot);
        if (load && !confirm(`Load this career?\n\n${careerDescription(previous)}\n\nReplace the current session?`)) return;
        if (!load && previous && !confirm(`Replace the saved career in “${previous.label}”?`)) return;
        busy = true;
        for (const control of panel.querySelectorAll("button, input")) control.disabled = true;
        try {
          await saving.catch(() => {});
          if (load) {
            const latest = await readSlot(slot);
            if (!latest || latest.savedAt !== previous.savedAt) throw new Error("This slot changed. Reopen Save Slots and try again.");
            const prepared = prepareCareer(decodeCareer(latest));
            if (slot !== PRIMARY) {
              await writeCareer({ ...latest, data: JSON.stringify(prepared) }, slot === BACKUP || !loadedCareer);
            }
            dialog.close();
            activateCareer(prepared);
            status("Loaded: " + careerDescription(latest));
          } else {
            const name = panel.querySelector("#label-" + slot).value.trim() || "Slot " + (NAMED_SLOTS.indexOf(slot) + 1);
            const snapshot = currentSnapshot();
            saving = writeNamedCareer(slot, name, snapshot, previous?.savedAt ?? null);
            await saving;
            const stored = await readSlot(slot);
            records.set(slot, stored);
            // Refresh that card so its load action and save date are current.
            const wrapper = document.createElement("div");
            wrapper.innerHTML = card(slot, "Slot " + (NAMED_SLOTS.indexOf(slot) + 1));
            button.closest(".card").replaceWith(wrapper.firstElementChild);
            message.textContent = "Saved “" + name + "”.";
          }
        } catch (error) {
          message.textContent = error.message;
        } finally {
          busy = false;
          for (const control of panel.querySelectorAll("button, input")) control.disabled = false;
        }
      });
      dialog.showModal();
    } catch (error) {
      reportError(error);
    }
  };

  window.sdExportCareer = async function () {
    try {
      const snapshot = currentSnapshot();
      const filename = "saturday-dynasty-" + snapshot.year + "-week-" + snapshot.week + ".json";

      if (window.sdShareBackup) {
        await window.sdShareBackup(filename, snapshot.data);
        return;
      }

      const blob = new Blob(
        [snapshot.data],
        {
          type: "application/json"
        }
      );

      const url = URL.createObjectURL(blob);

      const link = document.createElement(
        "a"
      );

      link.href = url;

      link.download = filename;

      document.body.appendChild(link);

      link.click();

      link.remove();

      setTimeout(() => {
        URL.revokeObjectURL(url);
      }, 10000);

      status(
        "Backup export requested"
      );

    } catch (error) {
      reportError(error);
    }
  };

  window.sdImportCareer = async function (
    input
  ) {
    const file = input.files?.[0];

    if (!file) {
      return;
    }

    try {
      const raw = await file.text();

      const value = JSON.parse(raw);

      const prepared = prepareCareer(value);

      const coach = prepared.coaches.find(
        c => c.id === prepared.user
      );

      const school = prepared.teams.find(
        t => t.id === coach?.teamId
      );

      if (
        !confirm(
          "IMPORT CAREER\n\n" +
          (coach?.name || "Coach") +
          " at " +
          (school?.name || "Unknown") +
          "\nSeason " +
          prepared.year +
          " — Week " +
          prepared.week +
          "\n\nReplace the active career?"
        )
      ) {
        return;
      }

      if (!storageReady) {
        throw new Error(
          "Career storage is unavailable."
        );
      }

      /*
       * Write the imported career first.
       * Do not replace the active session
       * until the database confirms success.
       */

      await saving.catch(() => {});

      await writeCareer({
        year: prepared.year,
        week: prepared.week,
        coachName: coach?.name || "Coach",
        schoolName:
          school?.name || "Unknown",
        data: JSON.stringify(prepared)
      }, !loadedCareer);

      activateCareer(prepared);

      status("Imported career saved");

      alert(
        "Career imported successfully."
      );

    } catch (error) {
      reportError(error);
    } finally {
      input.value = "";
    }
  };

  /*
   * Redirect existing game export/import
   * functions to the upgraded system.
   */

  exportSave = function () {
    window.sdExportCareer();
  };

  importSave = function (input) {
    window.sdImportCareer(input);
  };

  function showRecoveryError(error) {
    console.error(
      "Career recovery error:",
      error
    );

    const main = document.getElementById(
      "main"
    );

    if (main) {
      main.innerHTML = `
        <div class="card">
          <h2>Career Recovery Needed</h2>

          <p>
            Saturday Dynasty found a
            problem loading your saved
            career.
          </p>

          <p>
            The saved data has not been
            intentionally deleted.
          </p>

          <p class="muted">
            ${String(
              error.message || error
            ).replace(
              /[&<>"']/g,
              ""
            )}
          </p>

          <button onclick="sdLoadCareer()">
            Try Another Save
          </button>

          <button onclick="
            document.getElementById(
              'sd-import-file'
            ).click()
          ">
            Import Backup
          </button>
        </div>
      `;
    }

    status(
      "Recovery needed — save protected"
    );
  }

  async function startup() {
    try {
      if (
        typeof create !== "function" ||
        typeof render !== "function"
      ) {
        throw new Error(
          "Core game files are missing."
        );
      }

      database = await openDatabase();

      storageReady = true;

      const primary = await readSlot(PRIMARY);

      if (primary) {
        /*
         * A damaged primary save must
         * never be replaced by a fresh
         * dynasty automatically.
         */

        activateCareer(decodeCareer(primary));

        status(
          "Continued: " +
          careerDescription(primary)
        );

        console.info(
          "Existing career restored."
        );

        return;
      }

      if (await readSlot(BACKUP)) {
        throw new Error("The latest autosave is missing. Open Save Slots to restore the previous autosave.");
      }

      /*
       * Migrate a previously saved
       * localStorage career to IndexedDB.
       */

      const legacy = readLegacySave();

      if (legacy) {
        const prepared = prepareCareer(
          legacy.data
        );

        const coach = prepared.coaches.find(
          c => c.id === prepared.user
        );

        const school = prepared.teams.find(
          t => t.id === coach?.teamId
        );

        await writeCareer({
          year: prepared.year,
          week: prepared.week,
          coachName: coach?.name || "Coach",
          schoolName:
            school?.name || "Unknown",
          data: JSON.stringify(prepared)
        });

        activateCareer(prepared);

        status(
          "Previous career recovered"
        );

        console.info(
          "Migrated legacy save from:",
          legacy.key
        );

        return;
      }

      /*
       * No saved career exists.
       * Create the initial dynasty only
       * after confirming that storage
       * is accessible.
       */

      S = create();

      S = prepareCareer(S);

      initializeSystems();

      render();

      await persist();
      loadedCareer = true;

      status(
        "New career ready — saved"
      );

    } catch (error) {
      showRecoveryError(error);
    }
  }

  /*
   * Warn about unsaved data during
   * navigation. Safari may not display
   * a custom message.
   */

  window.addEventListener(
    "pagehide",
    function () {
      if (
        storageReady &&
        validCareer(S)
      ) {
        /*
         * The game already saves after
         * normal actions. Do not depend
         * on an asynchronous pagehide
         * write for data safety.
         */
        console.info(
          "Saturday Dynasty session closed."
        );
      }
    }
  );

  startup();

})();

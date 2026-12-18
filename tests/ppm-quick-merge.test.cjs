const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { test } = require("node:test");

const context = vm.createContext({});
for (const file of ["checklist.js", "reports.js", "quick-merge.js"]) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, "../js/features", file), "utf8"), context);
}

const date = "2026-12-18";
const stations = [
    { id: "a", name: "Alpha" },
    { id: "b", name: "Beta" }
];
const cameras = [
    { stationId: "a", cameraNo: "ABC01" },
    { stationId: "a", cameraNo: "ABC02" },
    { stationId: "a", cameraNo: "ABC010" },
    { stationId: "a", cameraNo: "CAM_A-03" },
    { stationId: "b", cameraNo: "XYZ74" },
    { stationId: "a", cameraNo: "SHARED01" },
    { stationId: "b", cameraNo: "SHARED01" }
];

function plan(text, sessions = [], inventory = cameras) {
    // Use existing application functions; all records here are synthetic.
    context.args = [text, date, stations, inventory, sessions];
    return JSON.parse(JSON.stringify(vm.runInContext("planQuickMerge(...args)", context)));
}

test("all separator variants match one registered camera and do not create duplicates", () => {
    const result = plan(
        [
            "ABC01",
            "abc 01",
            "ABC-01",
            "ABC_01",
            "ABC / 01",
            "ABC.01",
            "ABC:01",
            "ABC @ 01",
            "ABC---01",
            "ABC\t01",
            "ABC−01",
            "ABC💡01",
            "A-B-C-0-1"
        ].join("\n")
    );
    assert.equal(result.added, 1);
    assert.equal(result.duplicates, 12);
    assert.deepEqual(result.groups[0].cameraNames, ["ABC01"]);
    assert.deepEqual(result.unmatched, []);
});

test("date header variants, comma-separated codes and unnumbered report entries work", () => {
    const input =
        "Date 18/12/2026 Today camera list\nStation: *Alpha*\nABC 01, ABC_02\n" +
        "Cameras without number:\n*Road*: 2 Cameras\nTotal Cleaned: 4 Cameras";
    const result = plan(input);
    assert.deepEqual(result.groups[0].cameraNames, ["ABC01", "ABC02"]);
    assert.deepEqual(result.unnumbered, [{ location: "Road", count: 2 }]);
    assert.deepEqual(result.unknown, []);
    assert.deepEqual(result.unmatched, []);
    assert.equal(plan("Date: 2026-12-17\nABC01").unknown.length, 1);
    assert.equal(plan("Date: not a date\nABC01").unknown.length, 1);
    assert.equal(plan("Date: **2026-12-18**\nABC01").unknown.length, 0);
    assert.equal(plan("Date 18/12/26\nABC01").unknown.length, 1);
});

test("existing history recognizes separator spellings, without moving or deleting records", () => {
    const sessions = [
        {
            id: "existing",
            date,
            stationId: "a",
            stationName: "Alpha",
            cameraNames: ["abc_01"]
        }
    ];
    const before = JSON.stringify(sessions);
    const result = plan("ABC 01\nABC/02\nXYZ # 74", sessions);
    assert.equal(result.duplicates, 1);
    assert.equal(result.added, 2);
    assert.deepEqual(
        result.groups.map((g) => [g.stationName, g.cameraNames]),
        [
            ["Alpha", ["ABC02"]],
            ["Beta", ["XYZ74"]]
        ]
    );
    assert.equal(JSON.stringify(sessions), before);
});

test("unregistered possible codes are visible but never added, and longer IDs do not partially match", () => {
    const result = plan("ABC 999\nABC0100\nABC010\nABC01\nABC01X\nXYZ 999\nTotally unrelated text");
    assert.equal(result.added, 2);
    assert.deepEqual(result.groups[0].cameraNames, ["ABC010", "ABC01"]);
    assert.deepEqual(result.unmatched, ["ABC 999", "ABC0100", "ABC01X", "XYZ 999"]);
    assert.deepEqual(result.unknown, []);
});

test("matching uses actual registered stations; duplicate names need explicit station disambiguation", () => {
    const result = plan("Station: Alpha\nXYZ 74\nSHARED_01");
    assert.deepEqual(
        result.groups.map((g) => [g.stationName, g.cameraNames]),
        [
            ["Beta", ["XYZ74"]],
            ["Alpha", ["SHARED01"]]
        ]
    );
    const ambiguous = plan("SHARED 01");
    assert.equal(ambiguous.added, 0);
    assert.deepEqual(ambiguous.ambiguous, ["SHARED 01"]);
});

test("registered compound names and normalization collisions are preserved safely", () => {
    const result = plan("cam / a @ 03");
    assert.deepEqual(result.groups[0].cameraNames, ["CAM_A-03"]);
    const collision = plan("ABC_01", [], [...cameras, { stationId: "a", cameraNo: "ABC-01" }]);
    assert.equal(collision.added, 0);
    assert.deepEqual(collision.ambiguous, ["ABC_01"]);
});

test("empty inventory and unrelated report metadata cannot create camera records", () => {
    const result = plan(
        "DEWA CAMERA CLEANING\nDate: 2026-12-18\nName: Sample\nTotal Cleaned: 2 Cameras",
        [],
        []
    );
    assert.equal(result.added, 0);
    assert.deepEqual(result.groups, []);
    assert.deepEqual(result.unmatched, []);
});

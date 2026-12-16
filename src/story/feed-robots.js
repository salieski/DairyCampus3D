// Each HP2 trolley hangs from one of the parallel rail tubes. Independent
// circuits keep both robots working; a kitchen task only reserves its own robot.

export const RAIL = Object.freeze({
    x: -93.2,
    top: 3.465, // measured tube top in the campus asset
    tracks: Object.freeze([-94.2976, -92.1076]),
    trolleyContact: 2.65, // model-space running surface, below the motor housings
    north: -86.35, // north robot's parking place (end of the rail)
    fill: -80.5, // loading point beside the conveyor head
    south: -27.2, // south end of the rail
    split: -52, // north half ⟷ south half
    speed: 1.4, // m/s along the rail
    length: 3.72 // robot, along the rail
});

const LOAD_SECONDS = 5;
const DOSE_SECONDS = 6;
const CLEAR = 1.0; // m kept free ahead of a robot for people

export function createFeedRobots({ robots, ground = () => 0, puff = () => {}, pop = () => {}, rng = Math.random } = {}) {
    // robots: [{ root }] — index 0 south, index 1 north (the story's triomaticA / B).
    const r = robots.map((m, i) => ({
        root: m.root,
        role: i === 1 ? 'north' : 'south',
        x: RAIL.tracks[i % RAIL.tracks.length],
        z: m.root.position.z,
        target: m.root.position.z,
        state: 'idle',
        timer: 0,
        blocked: false,
        beepAt: 0,
        scripted: null,
        dosing: 0,
        doseAt: 0
    }));
    const north = r.find(b => b.role === 'north');
    const south = r.find(b => b.role === 'south');
    let clock = 0;
    let paused = false;

    // Start positions: north robot parked, south robot in its half.
    if (north) north.z = north.target = RAIL.north;
    if (south) south.z = south.target = -38;

    function place(b) {
        b.root.position.x = b.x;
        b.root.position.z = b.z;
        b.root.position.y = RAIL.top - RAIL.trolleyContact;
    }
    r.forEach(place);

    // Both rows are serviced on every circuit, with a staggered initial position.
    function plan(b) {
        b.jobs = [
            { go: RAIL.fill },
            { wait: LOAD_SECONDS, load: true },
            ...[-66.5, -56.3, -46.1, -35.9, -29.7].flatMap(z => [
                { go: z }, { wait: DOSE_SECONDS, dose: true }
            ])
        ];
        b.state = 'job';
    }

    function peopleAhead(b, people, dir) {
        if (!dir) return false;
        const front = b.z + dir * (RAIL.length / 2);
        for (const p of people) {
            if (!p || Math.abs(p.x - b.x) > 0.9 || (p.y ?? 0) > 3.2) continue;
            const ahead = (p.z - front) * dir;
            if (ahead > -RAIL.length && ahead < CLEAR) return true;
        }
        return false;
    }

    /** Return to its starting point before resuming the feeding circuit. */
    function goHome(b) {
        b.jobs = [{ go: b.role === 'north' ? RAIL.north : -38 }];
        b.state = 'job';
    }

    function drive(b, dt, people) {
        const left = b.target - b.z;
        if (Math.abs(left) < 0.01) return true;
        const dir = Math.sign(left);
        b.blocked = peopleAhead(b, people, dir);
        if (b.blocked) {
            if (clock > b.beepAt) {
                b.beepAt = clock + 2.2;
                pop('piep', { x: b.x, y: 1.9, z: b.z + dir * (RAIL.length / 2 + 0.2) });
            }
            return false;
        }
        b.z += dir * Math.min(Math.abs(left), RAIL.speed * dt);
        return Math.abs(b.target - b.z) < 0.01;
    }

    function stepJobs(b, dt, people) {
        const job = b.jobs?.[0];
        if (!job) return;
        if (job.go !== undefined) {
            b.target = job.go;
            if (drive(b, dt, people)) b.jobs.shift();
        } else if (job.wait !== undefined) {
            job.t = (job.t || 0) + dt;
            if (job.dose) b.dosing = job.t;
            if (job.load && Math.floor(job.t * 3) !== Math.floor((job.t - dt) * 3)) puff({ x: b.x, y: 2.8, z: b.z }, 'load');
            if (job.t >= job.wait) {
                b.dosing = 0;
                b.jobs.shift();
            }
        }
        if (!b.jobs.length) {
            b.state = 'idle';
        }
    }

    return {
        robots: r,
        /** People: [{ x, z }] the robots must not drive into. */
        update(dt, people = []) {
            clock += dt;
            for (const b of r) {
                if (b.scripted) {
                    b.target = b.scripted.z;
                    if (drive(b, dt, people) && b.scripted.resolve) {
                        const done = b.scripted.resolve;
                        b.scripted.resolve = null;
                        done();
                    }
                } else if (!paused) {
                    if (b.state === 'idle') plan(b);
                    if (b.state === 'job') stepJobs(b, dt, people);
                }
                // Dosing: feed dropping from the robot into the bins on both sides.
                if (b.dosing && clock > b.doseAt) {
                    b.doseAt = clock + 0.18;
                    puff({ x: b.x + (b.role === 'south' ? -1.44 : 1.39), y: 1.2, z: b.z + (rng() - 0.5) * 2.4 }, 'dose');
                }
                place(b);
            }
        },
        /**
         * The story takes robot `i`: it drives to rail position z (the other continues
         * feeding) and stays there until released. Resolves on arrival.
         */
        take(i, z) {
            const b = r[i];
            if (!b) return Promise.resolve();
            b.jobs = null;
            b.state = 'idle';
            b.dosing = 0;
            return new Promise(resolve => (b.scripted = { z: Math.max(RAIL.north, Math.min(RAIL.south, z)), resolve }));
        },
        /** Robot i doses where it stands for `seconds` (story). */
        dose(i, seconds = DOSE_SECONDS) {
            const b = r[i];
            if (!b) return;
            b.dosing = 0.01;
            setTimeout(() => (b.dosing = 0), seconds * 1000);
        },
        release(i) {
            const b = r[i];
            if (!b) return;
            b.scripted = null;
            goHome(b);
        },
        set paused(on) {
            paused = !!on;
        },
        /** The loading robot for the kitchen (the north one) and where it loads. */
        get loader() {
            return r.indexOf(north);
        },
        state: () => r.map(b => ({ role: b.role, x: b.x, z: +b.z.toFixed(2), state: b.scripted ? 'story' : b.state, blocked: b.blocked, dosing: !!b.dosing }))
    };
}

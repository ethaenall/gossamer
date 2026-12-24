// Use the same generated AnTT functions and solver sources as the browser kernel.
#![allow(dead_code)]
include!("../.build/verification/rules.rt");
include!("../solver/world.rt");
include!("../solver/contact.rt");

const A: usize = NX * 13 + 17;
fn xyz(p: V) -> [f32; 3] {
    [p.x, p.y, p.z]
}

fn face(w: &World) -> [[f32; 3]; 3] {
    [A, A + NX, A + 1].map(|i| xyz(w.bodies[i].p))
}

fn sheet() -> World {
    let mut w = World::new();
    // Deliberate stress pose. Stretch the sheet so the falling drop passes
    // outside every vertex's 0.144 contact gap. Keep the links and pins.
    for k in 0..SHEET {
        let x = (k % NX) as f32 - 17.42;
        let z = (k / NX) as f32 - 13.43;
        let p = v(x * 0.25, -0.05, z * 0.25);
        w.bodies[k].p = p;
        w.bodies[k].old = p - v(0., 0.097 + x * 0.002 + z * 0.003, 0.);
    }
    w
}

fn step(w: &mut World) {
    w.step(0., 0., 0., 0.5, 0.06, -0.04);
}

fn compare(name: &str, d: Body, a: Body, b: Body, c: Body) {
    let (t, wa, wb, wc, n) = sweep(&d, &a, &b, &c, 0.062);
    let hit = if t > 1.0 {
        "null".to_string()
    } else {
        format!(
            r#"{{"time":{t:?},"weights":{:?},"normal":{:?}}}"#,
            [wa, wb, wc],
            xyz(n)
        )
    };
    // Give the JS oracle the exact endpoints represented by the solver's floats.
    let point = |p| xyz(p).map(f64::from);
    println!(
        r#"{{"name":"{name}","drop0":{:?},"drop1":{:?},"face0":{:?},"face1":{:?},"hit":{hit}}}"#,
        point(d.old),
        point(d.p),
        [a, b, c].map(|v| point(v.old)),
        [a, b, c].map(|v| point(v.p))
    );
}

fn seeded_sweeps() {
    let mut rng = World::new();
    rng.seed = 11;
    for i in 0..16 {
        let side = if i % 2 == 0 { 1.0 } else { -1.0 };
        let origin = v(rng.random() * 4., rng.random() * 3., rng.random() * 4.);
        let shift = v(0.01 * rng.random(), side * 0.095, 0.01 * rng.random());
        let width = 0.22 + 0.06 * rng.random();
        let depth = 0.22 + 0.06 * rng.random();
        let vertex = |x, z, tilt| {
            let old = origin + v(x, 0., z);
            Body {
                old,
                ..Body::new(old + shift + v(0., tilt, 0.), 0.32, CLOTH)
            }
        };
        let a = vertex(0., 0., 0.);
        let b = vertex(0., depth, 0.02 * rng.random());
        let c = vertex(width, 0., 0.02 * rng.random());
        let drop = |x, h, z| {
            let old = origin + v(x, side * h, z);
            Body {
                old,
                ..Body::new(old - v(0., side * 0.10, 0.), 1.8, WATER)
            }
        };
        let x = width * (0.3 + 0.1 * rng.random());
        let z = depth * (0.4 + 0.1 * rng.random());
        let h = 0.10 + 0.02 * rng.random();
        let outside = -0.03 + 0.018 * rng.random();
        let d = drop(x, h, z);
        let edge = drop(outside, h, z);
        compare("face", d, a, b, c);
        compare("stationary drop", Body { p: d.old, ..d }, a, b, c);
        compare("edge", edge, a, b, c);
        compare("segment", edge, a, b, b);
        compare("point", drop(outside, h, -0.018), a, a, a);
        // C moves across A halfway through the tick. Contact follows the fold.
        let folded = Body {
            p: a.p - v(width, 0., 0.),
            ..c
        };
        compare("fold", drop(-0.02, 0.20, z), a, b, folded);
        compare("clear above", drop(x, 0.274, z), a, b, c);
        compare("clear past edge", drop(-0.08, h, z), a, b, c);
    }
}

// The grid holds the end position, two cells below a shared edge.
// Face 0 is visited first but hit later. Equal times keep the first half
// of the upper square. Neither a duplicate nor a stale hit may survive.
fn first_face() {
    let mut w = World::new();
    for k in 0..SHEET {
        let x = (k % NX) as f32 - 17.5;
        let z = (k / NX) as f32 - 13.5;
        w.bodies[k] = Body::new(v(x * 0.25, 0., z * 0.25), 0.32, CLOTH);
    }
    for (k, i) in [(0, A), (1, A + 1), (NX, A + NX)] {
        w.bodies[k] = Body::new(w.bodies[i].p - v(0., 0.08, 0.), 0.32, CLOTH);
    }
    let mut d = Body::new(v(0., -0.24, 0.), 1.8, WATER);
    d.old = v(0., 0.30, 0.);
    w.bodies.push(d);
    w.faces();
    let h = w.touches[0];
    assert_eq!((h.a, h.b, h.c), (A, A + 1, A + NX), "first face");
    assert!((h.t - (0.30 - RADIUS as f64) / 0.54).abs() < 1e-6);
    assert_eq!((h.wa, h.wb, h.wc), (0., 0.5, 0.5));
    // A has zero initial weight. Once the shared edge moves downward
    // a new closest point can give A a share of the next correction.
    let (mut a, mut b, mut c) = (w.bodies[A], w.bodies[A + 1], w.bodies[A + NX]);
    let mut sample = ContactSample::default();
    assert!(project_face(&mut d, &mut a, &mut b, &mut c, &h, &mut sample));
    assert_eq!(a.p.y, 0.);
    assert_eq!(sample.first + sample.second, 0);
    w.resolve_faces();
    assert_eq!(w.hits[0], 1);
    assert!(w.bodies[A + 1].p.y < 0.);
    assert!((w.bodies[A + 1].p.y - w.bodies[A + NX].p.y).abs() < 1e-6);
    assert!(above(&w, START, A, A + 1, A + NX) >= RADIUS as f64 - 1e-4);
    w.bodies[START] = Body::new(v(0., 1., 0.), 1.8, WATER);
    w.faces();
    assert!(w.touches[0].t > 1.0);
}

fn reaction_checks() {
    let h = Touch {
        wa: 0.5, wb: 0.25, wc: 0.25, normal: v(0., 1., 0.), side: -1., ..Touch::default()
    };
    for j in [-8388607, -7, -1, 0, 1, 7, 8388607] {
        let (a, b, c) = reaction(j, &h);
        assert_eq!(j + a + b + c, 0);
        assert_eq!((b, c), (-(j / 4), -(j / 4)));
    }
    for (wa, wb, wc, expected) in [
        (0.25, 0.5, 0.25, (1, 5, 1)),
        (0.25, 0.25, 0.5, (1, 1, 5)),
        (0.5, 0.5, 0., (4, 3, 0)),
        (0., 0.5, 0.5, (0, 4, 3)),
        (0., 0., 1., (0, 0, 7)),
    ] {
        let hit = Touch { wa, wb, wc, ..h };
        assert_eq!(reaction(-7, &hit), expected);
        let (a, b, c) = expected;
        assert_eq!(reaction(7, &hit), (-a, -b, -c));
    }
    let mut pin = Body::new(v(0., 0., 0.), 0., CLOTH);
    let mut b = Body::new(v(1., 0., 0.), 0.32, CLOTH);
    let mut c = Body::new(v(0., 0., 1.), 0.32, CLOTH);
    // The drop starts at contact above the face and crosses it.
    let mut d = Body::new(v(0.25, -0.01, 0.25), 1.8, WATER);
    d.old.y = RADIUS;
    let mut sample = ContactSample::default();
    assert!(press(&mut d, &mut pin, &mut b, &mut c, &h, &mut sample));
    assert_eq!(xyz(pin.p), [0.; 3]);
    assert!(b.p.y < 0. && b.p.y == c.p.y);
    assert!((d.p.y - 0.5 * b.p.y - RADIUS).abs() < 1e-6);
    assert!(sample.first > 0 && sample.first + sample.second == 0);
    let (support, _, _) = reaction(sample.first, &h);
    assert!(support < 0);
}

// The second face stands upright at a right angle to the first.
fn folded_edge() {
    for (separating, overlap) in [(true, 0.), (true, 1e-6), (false, 0.)] {
        let mut w = World::new();
        let x = if separating { 0. } else { 1e-10 };
        for k in 0..SHEET {
            w.bodies[k] = Body::new(v(x, 0.5, 0.), 0., CLOTH);
        }
        w.bodies[0] = Body::new(v(0.5, 0., 0.), 0., CLOTH);
        w.bodies[1] = Body::new(v(x, 0., -0.3), 0., CLOTH);
        w.bodies[NX] = Body::new(v(x, 0., 0.3), 0., CLOTH);
        let mut d = Body::new(v(-0.02, RADIUS + 0.01, 0.), 1.8, WATER);
        d.old = v(0.07, RADIUS - overlap, 0.);
        if overlap > 0. {
            // The floor still overlaps by one float step, too little
            // for any integer impulse. It must not hide the wall.
            d.p = v(0.01, RADIUS - 1./134217728., 0.);
        }
        if !separating {
            // Both times round to 0.5 in single precision.
            d.old = v(RADIUS + 1./64., RADIUS + 1./64., 0.);
            d.p = v(RADIUS - 1./64., RADIUS - 1./64., 0.);
        }
        w.bodies.push(d);
        w.faces();
        let h = w.touches[0];
        assert_eq!([h.a, h.b, h.c], [1, NX, NX + 1], "folded edge");
        assert!(h.t > 0. && h.t < 0.5 && h.normal.x > 0.999);
        w.resolve_faces();
        assert!(w.bodies[START].p.x >= RADIUS - 1e-6);
    }
}

fn grazing_face() {
    let drop = Body::new(v(0., 0., 0.), 1.8, WATER);
    let eps = 1.0f32 / 134217728.0;
    let h = RADIUS + eps;
    let time = |drift: f32| {
        let vertex = |u: f32, z: f32| {
            let mut p = Body::new(v(h, u, z), 0.32, CLOTH);
            p.p = v(h - (u + drift), u + (h - z) * 0.5, z);
            p
        };
        let a = vertex(3. / 64., -0.125);
        let b = vertex(-3. / 64., -0.125);
        let c = vertex(0., 0.25);
        sweep(&drop, &a, &b, &c, RADIUS).0
    };
    // Normal (1,t,t²/2) gives distance h - drift*t/(1+t²/2).
    assert!((time(2. * eps) - (2.0 - 2.0f64.sqrt())).abs() < 1e-5);
    assert!(time(0.) > 1.);

    // The face starts at the radius and moves away, then rotates back.
    // Its distance is (r + s*t) / sqrt(1 + t²/4).
    let s = 1.0 / 256.0;
    let vertex = |y: f32, z: f32| {
        let mut p = Body::new(v(RADIUS, y, z), 0.32, CLOTH);
        p.p.x += s - 0.5 * y;
        p
    };
    let a = vertex(0.0625, -0.125);
    let b = vertex(-0.0625, -0.125);
    let c = vertex(0., 0.125);
    let (r, s) = (RADIUS as f64, s as f64);
    let expected = 2.0 * r * s / (r * r / 4.0 - s * s);
    assert!((sweep(&drop, &a, &b, &c, RADIUS).0 - expected).abs() < 1e-6);

    // Start just inside the radius. The plane first clears, then
    // returns. An impact a quarter tick in must still take priority.
    let offset = v(1e-6, 0., 0.);
    let [a, b, c] = [a, b, c].map(|p| Body { p: p.p - offset, old: p.old - offset, ..p });
    let h = a.old.x as f64;
    let k = r * r / 4. - s * s;
    let entry = (h * s + (h * h * s * s - k * (r * r - h * h)).sqrt()) / k;
    let actual = sweep(&drop, &a, &b, &c, RADIUS).0;
    assert!(actual > 0.25 && (actual - entry).abs() < 2e-6);
}

// At half a tick AB grazes the sphere. C strikes it later. With
// the faster motion the entire triangle is clear again at the end.
fn strike_after_a_graze() {
    let s = 1. / 256.;
    let r = RADIUS as f64;
    // C = (x+s, x/2-s, 0), x = width*(2t-1). Solve |C-drop|² = r².
    // Once x >= 2s, the two possible intersections along AC have
    // parameter product x²/(s²+(x/2-s)²) > 1. C enters first.
    let x = (r - s - ((r - s).powi(2) - 10. * s * (r + s)).sqrt()) / 2.5;
    for width in [1./16., 1./64.] {
        let mut w = World::new();
        let path = |dx: f32, y, dy, z| Body {
            old: v(dx - width, y - dy, z),
            ..Body::new(v(dx + width, y + dy, z), 0., CLOTH)
        };
        w.bodies[..SHEET].fill(path(0., 0., 0., 0.25));
        w.bodies[1] = path(0., 0., 0., 0.);
        w.bodies[0] = path(s as f32, -s as f32, width / 2., 0.);
        w.bodies.push(Body::new(v(0., RADIUS, 0.), 1.8, WATER));
        w.faces();
        let t = 0.5 + x / (2. * width as f64);
        assert!((w.touches[0].t - t).abs() < 1e-7);
        w.resolve_faces();
        assert!(w.bodies[START].p.y > RADIUS + 1e-4);
    }
    // The foot starts sliding along AB at 1/4. The triangle only
    // starts pushing at 1/2 when the tip turns above AB. A second
    // corner arriving in between must get the first response.
    for other in [0.375f32, 0.625] {
        let mut w = World::new();
        let pin = |old, p| Body { old, ..Body::new(p, 0., CLOTH) };
        let at = |x: f32, y: f32, z: f32| v(x/64., y/64., z/64.);
        w.bodies[..SHEET].fill(pin(at(4., -2., 4.), at(4., 2., 4.)));
        w.bodies[0] = Body::new(v(0., 0., 0.), 0., CLOTH);
        w.bodies[1] = Body::new(at(0., 0., 8.), 0., CLOTH);
        w.bodies[LOW] = pin(at(0., -2.*other, -1.), at(0., 2.-2.*other, 3.));
        let old = v(0., RADIUS, -1./64.);
        w.bodies.push(Body { old, ..Body::new(v(0., RADIUS, 3./64.), 1.8, WATER) });
        w.faces();
        let h = w.touches[0];
        assert!((h.t - other.min(0.5) as f64).abs() < 1e-7, "sliding before entry");
        assert_eq!(h.c == LOW, other < 0.5);
        w.resolve_faces();
        assert_eq!(w.hits[0], 1, "one strike on a slide");
        assert!(w.bodies[START].p.y > RADIUS);
    }
}

fn turning_face() {
    let cloth = |x, z| Body::new(v(x, 0., z), 0.32, CLOTH);
    let (a, b, mut c) = (cloth(-1., 0.), cloth(1., 0.), cloth(0., 1.));
    c.p.y = 0.1;
    // Distance to y = 0.1*t*z is height / sqrt(1 + (0.1*t)^2).
    let time = |y| sweep(&Body::new(v(0., y, 0.), 1.8, WATER), &a, &b, &c, RADIUS).0;
    let height = 0.0622f32;
    let expected = ((height / RADIUS).powi(2) - 1.).sqrt() / c.p.y;
    assert!((time(height) - expected as f64).abs() < 0.00002);
    assert!(time(0.0624) > 1.);

    // At contact the face is horizontal, then its tip keeps rising and
    // the drop moves toward the tip. The impact plane alone is too low.
    let (mut a, mut b, mut c) = (cloth(-0.5, 0.), cloth(0.5, 0.), cloth(0., 0.5));
    c.old.y = -0.05;
    c.p.y = 0.05;
    let mut d = Body::new(v(0., RADIUS, 0.3), 1.8, WATER);
    d.old.z = 0.2;
    let (t, wa, wb, wc, normal) = sweep(&d, &a, &b, &c, RADIUS);
    assert!((t - 0.5).abs() < 1e-6);
    let side = impact_side(&a, &b, &c, t, normal);
    let h = Touch { t, wa, wb, wc, normal, side, ..Touch::default() };
    for _ in 0..3 {
        press(&mut d, &mut a, &mut b, &mut c, &h, &mut ContactSample::default());
    }
    let n = (wide(c.p) - wide(a.p)).cross(wide(b.p) - wide(a.p)).unit();
    assert!((wide(d.p) - wide(a.p)).dot(n) >= RADIUS as f64 - 1e-4);
    assert!(c.p.y < 0.05);
}

fn above(w: &World, id: usize, a: usize, b: usize, c: usize) -> f64 {
    let at = |i: usize| wide(w.bodies[i].p);
    let n = (at(b) - at(a)).cross(at(c) - at(a)).unit();
    let upward = if n.y < 0. { n * -1. } else { n };
    (at(id) - at(a)).dot(upward)
}

fn opposing_drops() {
    for sign in [-1., 1.] {
        let mut w = World::new();
        for k in 0..SHEET {
            w.bodies[k] = Body::new(v(0., 0., 1.), 0.32, CLOTH);
        }
        w.bodies[0] = Body::new(v(-1., 0., -0.5), 0.32, CLOTH);
        w.bodies[1] = Body::new(v(1., 0., -0.5), 0.32, CLOTH);
        for side in [sign, -sign] {
            let x = if side > 0. { 0. } else { 0.25 };
            let mut d = Body::new(v(x, side * 0.02, 0.), 1.8, WATER);
            d.old.y = side * 0.08;
            w.bodies.push(d);
        }
        w.faces();
        w.resolve_faces();
        assert_eq!(w.hits[0], 2);
        for i in START..START + 2 {
            let side = w.bodies[i].old.y.signum() as f64;
            assert!(side * above(&w, i, 0, 1, NX) >= RADIUS as f64 - 1e-4);
        }
    }
}

fn coincident_edge() {
    let mut w = World::new();
    let pin = |x, z| Body::new(v(x, 0., z), 0., CLOTH);
    w.bodies[..SHEET].fill(pin(0.25, 0.));
    w.bodies[0] = pin(-0.25, 0.);
    w.bodies[1] = pin(0., -0.25);
    w.bodies[NX] = pin(0., 0.25);
    w.bodies.push(Body::new(V::default(), 1.8, WATER));
    w.faces();
    w.resolve_faces();
    // One correction, despite the two opposite grid windings.
    assert_eq!(w.hits[0], 1);
    assert!((w.bodies[START].p.y.abs() - RADIUS).abs() < 1e-6);
    assert_eq!(w.sample.normal.abs(), (RADIUS / 1.8 * SCALE) as i64);
    for i in [1, NX] {
        assert!((w.bodies[i].wet - 0.035).abs() < 1e-6);
    }
}

fn slide_across_edge(mobility: f32) {
    let mut w = World::new();
    for k in 0..SHEET {
        w.bodies[k] = Body::new(v(0.25, 0., 0.), 0., CLOTH);
    }
    w.bodies[0].p.x = -0.25;
    w.bodies[0].old = w.bodies[0].p;
    w.bodies[1] = Body::new(v(0., 0., -0.25), mobility, CLOTH);
    w.bodies[NX] = Body::new(v(0., 0., 0.25), mobility, CLOTH);
    let mut d = Body::new(v(0.08, 0.04, 0.), 1.8, WATER);
    d.old = v(-0.02, 0.064, 0.);
    w.bodies.push(d);
    w.faces();
    assert_eq!(w.touches[0].a, 0);
    w.resolve_faces();
    assert!(above(&w, START, 1, NX, NX + 1) >= RADIUS as f64 - 1e-4);
    assert_eq!(w.hits[0], 1);
}

// The held vertex travels 0.015 per link pass. A sweep just after the
// first pass would miss. Compare the actual prediction with a separate
// step of the sheet and free drop.
fn grabbed_vertex() {
    let sheet = || {
        let mut w = World::new();
        w.links.clear();
        for k in 0..SHEET {
            let x = (k % NX) as f32 - 17.25;
            let z = (k / NX) as f32 - 13.25;
            w.bodies[k] = Body::new(v(x * 0.6, -1.5, z * 0.6), 0., CLOTH);
        }
        w.bodies[A].w = 0.32;
        w.grab = A;
        w.target = w.bodies[A].p + v(0., 0.3, 0.);
        w
    };
    let d = Body::new(v(0., -1.42, 0.), 1.8, WATER);
    let mut free = World::new();
    free.bodies.push(d);
    free.integrate();
    let mut alone = sheet();
    step(&mut alone);
    let (a, b, c) = (alone.bodies[A], alone.bodies[A + 1], alone.bodies[A + NX]);
    let t = sweep(&free.bodies[START], &a, &b, &c, RADIUS).0;
    assert!(t > 0.25 && t < 1.);
    let mut w = sheet();
    w.bodies.push(d);
    step(&mut w);
    let h = w.touches[0];
    assert_eq!((h.a, h.b, h.c), (A, A + 1, A + NX));
    assert!((h.t - t).abs() < 1e-6);
    assert!(w.bodies[A].p.y < a.p.y);
    assert!(w.bodies[START].p.y > free.bodies[START].p.y);
}

fn main() {
    if std::env::args().nth(1).as_deref() == Some("--contacts") {
        first_face();
        reaction_checks();
        turning_face();
        response_normals();
        rotating_segment();
        folded_edge();
        initial_touch();
        folded_ties();
        coincident_edge();
        slide_across_edge(0.);
        slide_across_edge(0.32);
        opposing_drops();
        grabbed_vertex();
        grazing_face();
        strike_after_a_graze();
        turning_edges();
        unfolding_corner();
        slide_to_far_edge();
        slide_across_vertex();
        parallel_contacts();
        collapse_at_impact();
        parallel_segments();
        folded_neighbors();
        rounded_first_strike();
        separating_overlap();
        around_a_wall();
        turning_segment();
        all_grid_faces();
        rotating_entry();
        crossing_parity();
        adjacent_impulses();
        second_face();
        passed_folds();
        thin_returns();
        back_around_the_rim();
        return;
    }
    if std::env::args().nth(1).as_deref() == Some("--sweeps") {
        return seeded_sweeps();
    }
    // Compare a coupled step against the sheet and drop advancing separately.
    let mut control = sheet();
    let start = face(&control);
    step(&mut control);
    for height in [0.05, 0.21] {
        let mut water = Body::new(v(0., height, 0.), 1.8, WATER);
        water.old = water.p + v(0., 0.1, 0.);
        let mut free = World::new();
        free.bodies.push(water);
        free.integrate();

        let mut together = sheet();
        together.bodies.push(water);
        together.emitted = 1;
        step(&mut together);

        println!(
            r#"{{"face0":{:?},"face1":{:?},"drop0":{:?},"drop1":{:?},"actualFace":{:?},"actualDrop":{:?},"impact":{:?}}}"#,
            start,
            face(&control),
            xyz(water.p),
            xyz(free.bodies[START].p),
            face(&together),
            xyz(together.bodies[START].p),
            together.touches[0].t
        );
    }
}

fn initial_touch() {
    let drop = Body::new(v(0., 0., 0.), 1.8, WATER);
    let vertex = |x, z, dy: f32| {
        let mut p = Body::new(v(x, RADIUS, z), 0.32, CLOTH);
        p.p.y += dy;
        p
    };
    // The first endpoint (or the first edge) leaves the sphere. Another
    // representation of the same closest point immediately enters it.
    let up = 1. / 32.;
    let c = vertex(0., 0., -up);
    let a = vertex(0., 0., up);
    let (t, wa, wb, wc, _) = sweep(&drop, &a, &c, &c, RADIUS);
    assert_eq!((t, wa, wb + wc), (0., 0., 1.));
    let a = vertex(-0.125, 0., up);
    let b = vertex(0.125, 0., up);
    let (t, _, _, wc, _) = sweep(&drop, &a, &b, &c, RADIUS);
    assert_eq!((t, wc), (0., 1.));

    // The rotating plane's distance is RADIUS / sqrt(1 + t²/16).
    // Its first derivative vanishes even though entry is immediate.
    let a = vertex(-0.125, -0.125, -up);
    let b = vertex(0.125, -0.125, -up);
    let c = vertex(0., 0.125, up);
    assert_eq!(sweep(&drop, &a, &b, &c, RADIUS).0, 0.);
}

fn folded_ties() {
    let mut w = World::new();
    for k in 0..SHEET {
        w.bodies[k] = Body::new(v(0., 0.5, 0.), 0., CLOTH);
    }
    w.bodies[0] = Body::new(v(0.5, 0., 0.), 0., CLOTH);
    w.bodies[1] = Body::new(v(0., 0., -0.25), 0., CLOTH);
    w.bodies[NX] = Body::new(v(0., 0., 0.25), 0., CLOTH);

    // Sliding on the floor must not hide an incoming hit on the wall.
    let mut d = Body::new(v(-0.015625, RADIUS, 0.), 1.8, WATER);
    d.old = v(0.078125, RADIUS, 0.);
    w.bodies.push(d);
    w.faces();
    let h = w.touches[0];
    assert_eq!([h.a, h.b, h.c], [1, NX, NX + 1]);
    assert!((h.t - (0.078125 - RADIUS as f64) / 0.09375).abs() < 1e-12);
    w.resolve_faces();
    assert!(w.bodies[START].p.x >= RADIUS - 1e-6);

    // Same impact time, different normal speeds. The floor is first
    // in grid order even though the wall is approached more slowly.
    d.old = v(RADIUS + 1. / 128., RADIUS + 1. / 64., 0.);
    d.p = v(RADIUS - 1. / 128., RADIUS - 1. / 64., 0.);
    w.bodies[START] = d;
    w.faces();
    let h = w.touches[0];
    assert!((h.t - 0.5).abs() < 1e-12);
    assert_eq!([h.a, h.b, h.c], [0, 1, NX]);
    w.hits[0] = 0;
    w.resolve_faces();
    let p = w.bodies[START].p;
    assert!(p.x >= RADIUS - 1e-6 && p.y >= RADIUS - 1e-6);
    assert_eq!(w.hits[0], 1);

    // The tip crosses y=0 at precisely half a tick. The wall and
    // floor remain simultaneous despite different approach speeds.
    w.bodies[0].old.y = -1./33554432.;
    w.bodies[0].p.y = 1./33554432.;
    let t = sweep(&d, &w.bodies[0], &w.bodies[1], &w.bodies[NX], RADIUS).0;
    assert!((t - 0.5).abs() < 1e-14, "tilted time {t}");
    w.bodies[START] = d;
    w.faces();
    w.resolve_faces();
    assert!(w.bodies[START].p.x >= RADIUS - 1e-6, "tilted tie");

    // Floor normal (-3,4,0)/5. Both gaps reach the radius at 1/2
    // even when the floor closes thousands of times more slowly.
    w.bodies[0] = Body::new(v(0.5, 0.375, 0.), 0., CLOTH);
    for (dx, extra) in [(1./128., 1./1048576.), (1./32., 1./64.)] {
        let dy = 0.75 * dx + extra;
        d.old = v(RADIUS + dx, 2. * RADIUS + dy, 0.);
        d.p = v(RADIUS - dx, 2. * RADIUS - dy, 0.);
        w.bodies[START] = d;
        w.faces();
        assert_eq!((w.touches[0].a, w.ties[0].len()), (0, 1));
        w.resolve_faces();
        let p = w.bodies[START].p;
        assert!(p.x >= RADIUS - 1e-4 && 0.8 * p.y - 0.6 * p.x >= RADIUS - 1e-4);
    }

    // At height two the floor impulse is one integer unit, but it
    // rounds away when added to the drop's stored coordinate.
    w.bodies[..SHEET].fill(Body::new(v(0., 2.5, 0.), 0., CLOTH));
    w.bodies[0] = Body::new(v(0.5, 2., 0.), 0., CLOTH);
    w.bodies[1] = Body::new(v(0., 2., -0.25), 0., CLOTH);
    w.bodies[NX] = Body::new(v(0., 2., 0.25), 0., CLOTH);
    let (y, step) = (2. + RADIUS, 1./4194304.);
    d.old = v(0.125, y - 2.*step, 0.);
    d.p = v(0.03125, y - step, 0.);
    w.bodies[START] = d;
    w.faces();
    w.resolve_faces();
    assert_eq!(w.touches[0].a, 1, "rounded position");
    assert_eq!(w.bodies[START].p.y, d.p.y);

    // At the centroid three rounded products add an extra ulp to
    // the floor height. The true residual still rounds to zero.
    let step = 1./8388608.;
    let floor = 1.5 + 2.*step;
    w.bodies[..SHEET].fill(Body::new(v(0., floor + 0.5, 0.), 0., CLOTH));
    w.bodies[0] = Body::new(v(0.375, floor, 0.), 0., CLOTH);
    w.bodies[1] = Body::new(v(0., floor, -0.25), 0., CLOTH);
    w.bodies[NX] = Body::new(v(0., floor, 0.25), 0., CLOTH);
    d.old = v(0.125, floor + RADIUS - 2.*step, 0.);
    d.p = v(1./32., floor + RADIUS - step, 0.);
    w.bodies[START] = d;
    w.faces();
    w.resolve_faces();
    assert_eq!(w.touches[0].a, 1, "rounded centroid");
    assert!((w.bodies[START].p.x - RADIUS).abs() < 1e-6 && w.bodies[START].p.y == d.p.y);
}

// Isolate one kinematic triangle. All remaining faces collapse onto
// its far edge or last vertex. Check the projected gaps analytically.
fn turning_edges() {
    let pin = |old, p| Body { old, ..Body::new(p, 0., CLOTH) };
    let run = |a: Body, b: Body, c: Body, old, p| {
        let mut w = World::new();
        w.bodies[..SHEET].fill(c);
        w.bodies[0] = a;
        w.bodies[1] = b;
        w.bodies.push(Body { old, ..Body::new(p, 1.8, WATER) });
        w.faces();
        w.resolve_faces();
        assert!(w.touches[0].t == 0. && w.touches[0].counted, "turn at contact");
        w.bodies[START].p
    };

    // The face turns under the drop, leaving its closest point
    // in the interior. No vertex ever rises above y=0.
    let edge = |z| pin(v(0., 0., z), v(1./32., 0., z));
    let tip = pin(v(1./32., -1./64., 0.), v(-1./32., -1./64., 0.));
    let start = v(0., RADIUS, 0.);
    let p = run(edge(-0.25), edge(0.25), tip, start, v(0., RADIUS - 1./128., 0.));
    assert!(p.x.abs() < 1e-6 && (p.y - RADIUS).abs() < 1e-6, "clear interior");

    // The tip rises, leaving an overlap on the same side. The
    // center remains above all three vertices during the turn.
    let tip = pin(v(1./32., -1./64., 0.), v(-1./32., 1./64., 0.));
    let p = run(edge(-0.25), edge(0.25), tip, start, v(0., RADIUS - 1./128., 0.));
    assert!((p.y + 0.25 * p.x - 1./128.) / 1.0625_f32.sqrt() >= RADIUS - 1e-4, "raised tip");

    // The edge rises and turns past the old normal. The center is
    // beyond BC, on its incoming side, for the final overlap.
    let edge = |z| pin(v(0.03, 0., z), v(-0.03, 0.07, z));
    let a = pin(V::default(), V::default());
    let p = run(a, edge(-0.25), edge(0.25), start, v(-0.08, 0.05, 0.));
    assert!((p.x + 0.03).hypot(p.y - 0.07) >= RADIUS - 1e-4
        && -7. * p.x - 3. * p.y > 0., "turned rim");

    // BC collapses at half a tick. Removing the common factor
    // gives a continuous normal (t, 1 - 1.5t, 0) through the turn.
    let l = 0.125;
    let tip = pin(v(l, 0., 0.), v(-l/2., -l, 0.));
    let edge = |z: f32| pin(v(-l, 0., z), v(l/2., l, -z));
    let p = run(tip, edge(-l), edge(l), start, v(0.08, 0.05, 0.));
    assert!((2. * p.x - p.y) / 5_f32.sqrt() >= RADIUS - 1e-4, "reopened face");

    // The base closes at 1/3 and reopens. The center stays over the
    // finite face until 1/2, when the tip is at (1,2,0) in 1/64 units.
    // The lower chord crosses after reopening. Both lift to R+1/64.
    let at = |x: f32, y: f32, z: f32| v(x/64., y/64., z/64.);
    let a = pin(at(0., 0., -2.), at(0., 0., 4.));
    let b = pin(at(0., 0., 2.), at(0., 0., -4.));
    let c = pin(at(4., 0., 0.), at(-2., 4., 0.));
    for y in [-1.5, 0.5] {
        let p = run(a, b, c, v(1./64., RADIUS, 0.), at(1., y, 0.));
        let signed = -(2.*p.x + p.y) / 5_f32.sqrt();
        if y < 0. {
            assert!(signed >= RADIUS - 1e-4, "lift after reopening");
        } else {
            assert!(signed < 0. && p.y > 4./64., "around reopened tip");
        }
    }

    // Every first impulse lifts the center to y = R + 1/64. Only
    // the lower chords cross the triangle before that correction.
    // Shifting C changes the last point from an interior to a rim.
    for z in [0., 3./64.] {
        let a = pin(v(0., 0., -0.25), v(0., 0., -0.25));
        let b = pin(v(0., 0., 0.25), v(0., 0., 0.25));
        let c = pin(v(4./64., 0., z), v(-2./64., 4./64., z));
        for y in [-1.5, -0.5, 4.5] {
            let p = run(a, b, c, v(1./64., RADIUS, 0.), v(1./64., y/64., 0.));
            let signed = -(2. * p.x + p.y) / 5_f32.sqrt();
            if y == -1.5 || (y == -0.5 && z == 0.) {
                assert!(signed >= RADIUS - 1e-4, "crossed before lift");
            } else {
                let rel = |b: Body| wide(b.p) - wide(p);
                let q = nearest(rel(a), rel(b), rel(c)).0;
                let lift = -(RADIUS + 3./64.) / 5_f32.sqrt();
                assert!(signed <= lift && p.y > 4./64. && q.dot(q).sqrt() >= RADIUS as f64 - 1e-4,
                    "around the tip");
            }
        }
    }

    // The lift puts both centers more than one radius from the
    // rotated face. Only the lower chord crossed before the tip
    // reached x = 1.75/64 at t = 3/8.
    let a = pin(at(0., 0., -16.), at(0., 0., -16.));
    let b = pin(at(0., 0., 16.), at(0., 0., 16.));
    for y in [-2.75, -2.5] {
        let p = run(a, b, c, v(1.75/64., RADIUS, 0.), at(1.75, y, 0.));
        let signed = -(2. * p.x + p.y) / 5_f32.sqrt();
        assert!(signed * (if y < -2.6 { 1. } else { -1. }) >= RADIUS - 1e-4, "beyond radius");
    }

    // y = R + t*z/4 pivots around the stationary contact point.
    let tip = |x, z| pin(v(x, RADIUS, z), v(x, RADIUS + 0.25 * z, z));
    let zero = V::default();
    let p = run(tip(-0.25, -0.25), tip(0.25, -0.25), tip(0., 0.25), zero, zero);
    assert!((RADIUS + 0.25 * p.z - p.y) / 1.0625_f32.sqrt() >= RADIUS - 1e-4);

    // In the translating frame x=t/8, the plane y=(53/40)*t*x
    // passes through the center and ends over a radius beyond it.
    let tip = |x: f32, z| pin(
        v(x * 5./64., 0., z),
        v(x * 5./64. - 5./256., x * 53./512., z),
    );
    let slope = 53./40.;
    let height = |p: V| (p.y - slope * (p.x + 5./256.)) / (1. + slope * slope).sqrt();
    let end = v(27./256., RADIUS, 0.);
    assert!(height(end) < -RADIUS);
    for overlap in [0., 1e-6] {
        let start = v(0., RADIUS - overlap, 0.);
        let p = run(tip(1., -0.25), tip(1., 0.25), tip(-1., 0.), start, end);
        assert!(height(p) >= RADIUS - 1e-4);
    }

    // The same pivot reduced to a line. The center still passes
    // through the finite segment at t = sqrt(8R / slope).
    let left = tip(-1., 0.);
    let p = run(tip(1., 0.), left, left, v(0., RADIUS, 0.), end);
    assert!(height(p) >= RADIUS - 1e-4, "turning segment");

    // With x=23t/128 the center crosses y=t*x inside the face,
    // then leaves the rim more than a radius behind.
    let tip = |x, z| pin(v(x, 0., z), v(x, x, z));
    let rim = 7./64.;
    let speed = 23./128.;
    assert!((RADIUS * speed).sqrt() < rim);
    // Start on the interior or the tip. Cycling the indices places a
    // collapsed neighbor on each edge, including the far rim.
    for left in [-1./64., 0.] {
        let mut corners = [tip(rim, -0.25), tip(rim, 0.25), tip(left, 0.)];
        for _ in 0..3 {
            let [a, b, c] = corners;
            let p = run(a, b, c, v(0., RADIUS, 0.), v(speed, RADIUS, 0.));
            assert!((p.y - p.x) / 2_f32.sqrt() >= RADIUS - 1e-4);
            corners.rotate_left(1);
        }
    }

    // The rim collapses at 32/33 or 1/3. After canceling the fall,
    // the center crosses y=t*x at x=sqrt(R*speed) between 6/64 and
    // 7/64. The shorter rim lets it go around the edge.
    for factor in [-1./32., -2.] {
        for edge in [7./64., 6./64.] {
            let end = v(speed, RADIUS - 1./128., 0.);
            let lip = |z| pin(v(edge, 0., z), v(edge, edge, z * factor));
            let p = run(tip(-1./64., 0.), lip(-1./32.), lip(1./32.), v(0., RADIUS, 0.), end);
            if edge == rim {
                assert!((p.y - p.x) / 2_f32.sqrt() >= RADIUS - 1e-4, "open crossing");
            } else {
                assert!(p.x == speed && (p.y - RADIUS).abs() < 1e-6, "rim exit");
            }
        }
    }

    // At t=1/2 the moving rim collapses just as the center passes
    // through the segment. Its volume has a double root there.
    let fold = |z| pin(v(0.25, 0., z), v(0., 0.25, -z));
    let a = pin(V::default(), V::default());
    let p = run(a, fold(-1./32.), fold(1./32.), start, v(2. * RADIUS, RADIUS, 0.));
    assert!(p.x <= -RADIUS + 1e-4, "crossing at collapse");

    // The next triangle is closer at the end but the center only
    // crosses the first one. Keep that crossing during the slide.
    let mut ledge = World::new();
    ledge.bodies[..SHEET].fill(pin(v(speed, 0., 0.), v(speed, rim, 0.)));
    ledge.bodies[0] = tip(0., 0.);
    ledge.bodies[1] = tip(rim, -0.25);
    ledge.bodies[NX] = tip(rim, 0.25);
    let old = v(0., RADIUS, 0.);
    ledge.bodies.push(Body { old, ..Body::new(v(speed, RADIUS, 0.), 1.8, WATER) });
    ledge.faces();
    ledge.resolve_faces();
    let end = ledge.bodies[START].p;
    assert!((end.y - end.x) / 2_f32.sqrt() >= RADIUS - 1e-4);
    assert_eq!(ledge.hits[0], 1);

    // Replace the ramp by a rotating line and the ledge by a line
    // just inside the radius. Its correction rounds to zero.
    let rim = 2. * RADIUS - 1./67108864.;
    let speed = 3./16.;
    let mut w = World::new();
    w.bodies[..SHEET].fill(pin(v(speed, 0., 0.), v(speed, rim, 0.)));
    w.bodies[0] = tip(0., 0.);
    w.bodies[1] = tip(rim, 0.);
    w.bodies[NX] = w.bodies[1];
    w.bodies.push(Body { old, ..Body::new(v(speed, RADIUS, 0.), 1.8, WATER) });
    w.faces();
    w.resolve_faces();
    let p = w.bodies[START].p;
    assert!((p.y - p.x) / 2_f32.sqrt() >= RADIUS - 1e-4, "segment before ledge");
    assert_eq!(w.hits[0], 1);

    // Both faces initially share one normal. They fold up in
    // opposite directions, leaving the closer gap on y=|x|/2.
    let tip = |x| pin(v(x, 0., 0.), v(x, 0.09375, 0.));
    let mut fold = World::new();
    fold.bodies[..SHEET].fill(tip(0.1875));
    fold.bodies[0] = tip(-0.1875);
    fold.bodies[1] = Body::new(v(0., 0., -0.25), 0., CLOTH);
    fold.bodies[NX] = Body::new(v(0., 0., 0.25), 0., CLOTH);
    fold.bodies.push(Body { old: v(0., RADIUS, 0.), ..Body::new(v(0., 0.04, 0.), 1.8, WATER) });
    fold.faces();
    fold.resolve_faces();
    let p = fold.bodies[START].p;
    assert!((p.y - 0.5 * p.x.abs()) / 1.25_f32.sqrt() >= RADIUS - 1e-4);
    assert_eq!(fold.hits[0], 1);

    // Edge AB turns from Z to X. The old edge normal is tangent to
    // the face and cannot open a gap under an interior projection.
    let a = pin(v(0., 0., -0.4), v(0.4, 0., 0.));
    let b = pin(v(0., 0., 0.4), v(-0.4, 0., 0.));
    let c = pin(v(0.4, 0., 0.), v(0., 0., 0.4));
    let p = run(a, b, c, v(-RADIUS, 0., 0.), v(0., 0.01, 0.02));
    assert!(p.z > 0. && p.x.abs() + p.z < 0.4 && p.y >= RADIUS - 1e-4);
    // Just outside the face, the closest point is still on AB.
    let p = run(a, b, c, v(-RADIUS, 0., 0.), v(0., 0.01, -0.01));
    assert!((p.y * p.y + p.z * p.z).sqrt() >= RADIUS - 1e-4);

    // A moves in slightly. The entire segment ends beyond x=0.09.
    // The new closest endpoint must not pull the drop through itself.
    let a = pin(v(0., -RADIUS, 0.), v(0.10, -0.061, 0.));
    let b = pin(v(0.17, -RADIUS, 0.), v(0.09, 0.003, 0.));
    let p = run(a, b, b, zero, zero);
    assert!(p.x.abs() < 1e-6 && (p.y - (RADIUS - 0.061)).abs() < 1e-6);

    // The drop crosses only the extension of a tilting plane.
    let mut w = World::new();
    w.bodies[..SHEET].fill(Body::new(v(0., 0., 0.25), 0., CLOTH));
    w.bodies[0] = pin(v(-0.05, 0., 0.), v(-0.05, -0.05, 0.));
    w.bodies[1] = Body::new(v(0., 0., -0.25), 0., CLOTH);
    let end = v(0.08, 0.07, 0.);
    w.bodies.push(Body { old: v(-0.005, 0.061999, 0.), ..Body::new(end, 1.8, WATER) });
    w.faces();
    w.resolve_faces();
    assert_eq!(xyz(w.bodies[START].p), xyz(end));
    assert_eq!(w.hits[0], 0);
}

fn unfolding_corner() {
    // All vertices overlap the drop at one point. Only one moves
    // through it, regardless of which corner of the face that is.
    let old = v(0., -0.061, 0.);
    let away = Body { old, ..Body::new(v(0.065, -0.070, 0.), 0., CLOTH) };
    let toward = Body { old, ..Body::new(v(0.072, 0.010, 0.), 0.32, CLOTH) };
    for id in [0, 1, LOW] {
        let mut w = World::new();
        w.bodies[..SHEET].fill(away);
        w.bodies[id] = toward;
        w.bodies.push(Body::new(V::default(), 1.8, WATER));
        w.faces();
        let h = w.touches[0];
        assert_eq!(h.t, 0., "unfolding corner");
        let corner = [h.a, h.b, h.c].iter().position(|&i| i == id).unwrap();
        assert_eq!([h.wa, h.wb, h.wc][corner], 1.);
        w.resolve_faces();
        assert!(w.bodies[START].p.y > 0. && w.bodies[id].p.y < toward.p.y);
    }
}

fn slide_to_far_edge() {
    let mut w = World::new();
    let tip = Body { old: v(0.16, 0., 0.25), ..Body::new(v(0.16, 0.04, 0.25), 0., CLOTH) };
    w.bodies[..SHEET].fill(tip);
    w.bodies[0] = Body::new(v(-0.25, 0., 0.), 0., CLOTH);
    w.bodies[1] = Body::new(v(0., 0., -0.25), 0., CLOTH);
    w.bodies[NX] = Body::new(v(0., 0., 0.25), 0., CLOTH);
    let mut d = Body::new(v(0.08, 0.04, 0.), 1.8, WATER);
    d.old = v(0., RADIUS, 0.);
    w.bodies.push(d);
    w.faces();
    assert_eq!(w.touches[0].a, 0);
    w.resolve_faces();
    let b = w.bodies[1].p;
    let e = tip.p - b;
    let delta = w.bodies[START].p - b;
    let radial = delta - e * (delta.dot(e) / e.dot(e)).clamp(0., 1.);
    assert!(radial.dot(radial).sqrt() >= RADIUS - 1e-4);
    assert_eq!(w.hits[0], 1);

    // Narrow the neighbor so the drop slides beyond its far edge
    // into a second neighbor, still in the same plane y = x/4.
    let moving = |x, z| Body { old: v(x, 0., z), ..Body::new(v(x, x / 4., z), 0., CLOTH) };
    w.bodies[NX + 1..SHEET].fill(moving(0.04, 0.25));
    w.bodies[2] = moving(0.20, -0.25);
    w.bodies[START] = d;
    w.hits[0] = 0;
    w.faces();
    w.resolve_faces();
    let p = w.bodies[START].p;
    assert!((p.y - p.x / 4.) / 1.0625_f32.sqrt() >= RADIUS - 1e-4);
    assert_eq!(w.hits[0], 1);

    // Collapse the intermediate face onto the shared edge.
    w.bodies[NX + 1..SHEET].fill(moving(0., 0.25));
    d.old = v(-0.02, 0.064, 0.);
    w.bodies[START] = d;
    w.faces();
    w.resolve_faces();
    assert!(above(&w, START, 1, 2, NX + 1) >= RADIUS as f64 - 1e-4);
}

fn collapse_at_impact() {
    // At half a tick two vertices coincide and touch the sphere.
    // Only the faster vertex supplies a representable impulse.
    let pin = |x: f32, y: f32| Body {
        old: v(x - 1./16., -y, 0.),
        ..Body::new(v(x + 1./16., y, 0.), 0., CLOTH)
    };
    let small = 1./33554432.;
    let mut tri = [pin(0., small), pin(0.125, small), pin(0., 1./32.)];
    let d = Body::new(v(0., RADIUS, 0.), 1.8, WATER);
    for k in (0..3).rev() {
        let (t, a, b, c, _) = sweep(&d, &tri[0], &tri[1], &tri[2], RADIUS);
        assert!(t == 0.5 && [a, b, c][k] == 1.);
        tri.rotate_left(1);
    }
    let mut w = World::new();
    w.bodies[..SHEET].fill(tri[1]);
    w.bodies[LOW - NX] = tri[0];
    w.bodies[LOW] = tri[2];
    w.bodies.push(d);
    w.faces();
    w.resolve_faces();
    assert!((w.bodies[START].p.y - RADIUS - 1./32.).abs() < 1e-6);
    assert_eq!(w.hits[0], 1);
}

fn slide_across_vertex() {
    let mut w = World::new();
    for k in 0..SHEET {
        let x = (k % NX) as f32 * 0.25 - 1.;
        let z = (k / NX) as f32 * 0.25 - 1.;
        let y = (-(x + z) / 8.).max(0.);
        w.bodies[k] = Body::new(v(x, y, z), 0., CLOTH);
    }
    // The flat face and its neighbors have the same closest vertex.
    // The drop finishes over the opposite sector, where y = -(x+z)/8.
    let old = v(0.02, 0.064, 0.02);
    w.bodies.push(Body { old, ..Body::new(v(-0.05, 0.04, -0.05), 1.8, WATER) });
    w.faces();
    w.resolve_faces();
    let p = w.bodies[START].p;
    assert!((p.y + (p.x + p.z) / 8.) / 1.03125_f32.sqrt() >= RADIUS - 1e-4);
    assert_eq!(w.hits[0], 1);
}

fn parallel_contacts() {
    // Two disjoint faces overlap. At half a tick they both touch the
    // drop, then the second face continues to rise.
    let mut w = World::new();
    w.bodies[..SHEET].fill(Body::new(v(0.25, 0., 0.), 0., CLOTH));
    for (tip, rise) in [(0, 0.), (SHEET - 1, 1./32.)] {
        let near = |i| if tip == 0 { i } else { tip - i };
        for (k, x, z) in [(0, -0.25, 0.), (1, 0.25, 0.25), (NX, 0.25, -0.25)] {
            let old = v(x, -rise, z);
            w.bodies[near(k)] = Body { old, ..Body::new(v(x, rise, z), 0., CLOTH) };
        }
    }
    let old = v(0., RADIUS + 1./64., 0.);
    w.bodies.push(Body { old, ..Body::new(v(0., RADIUS - 1./64., 0.), 1.8, WATER) });
    w.faces();
    assert!((w.touches[0].t - 0.5).abs() < 1e-12);
    w.resolve_faces();
    assert!(w.bodies[START].p.y >= RADIUS + 1./32. - 1e-6);
    assert_eq!(w.hits[0], 1);
}

fn response_normals() {
    let pin = |x, y, z| Body::new(v(x, y, z), 0., CLOTH);
    let hit = |d: &Body, a: &Body, b: &Body, c: &Body| {
        let (t, wa, wb, wc, normal) = sweep(d, a, b, c, RADIUS);
        assert!((0.0..=1.0).contains(&t));
        let side = impact_side(a, b, c, t, normal);
        let mut h = Touch { t, wa, wb, wc, normal, side, ..Touch::default() };
        h.pierced = crossed_side(d, a, b, c, &h);
        h
    };
    let mut sample = ContactSample::default();

    // The face turns past 90 degrees without collapsing. Its incoming
    // normal at the end is (-3,-1,0)/sqrt(10), for either vertex order.
    for reverse in [false, true] {
        for initial in [false, true] {
            let z = if reverse { 0.5 } else { -0.5 };
            let (mut a, mut b) = (pin(0., 0., z), pin(0., 0., -z));
            let mut c = pin(0.06, 0., 0.2);
            c.p = v(-0.02, 0.06, 0.2);
            let mut d = Body::new(v(0., 0.063, 0.), 1.8, WATER);
            d.p = v(0.006, 0.0045, 0.);
            let h = hit(&d, &a, &b, &c);
            assert_eq!(h.side, if reverse { -1. } else { 1. });
            if initial {
                project_face(&mut d, &mut a, &mut b, &mut c, &h, &mut sample);
            }
            for _ in 0..3 {
                press(&mut d, &mut a, &mut b, &mut c, &h, &mut sample);
                assert!((-3. * d.p.x - d.p.y) / 10.0f32.sqrt() >= RADIUS - 1e-6);
            }
        }
    }

    // The tip crosses AB after impact. Its reversal cannot carry a side
    // through the collapse, so the drop stays above the horizontal face.
    let (mut a, mut b, mut c) = (pin(0., 0., -0.25), pin(0., 0., 0.25), pin(0.1, 0., 0.));
    c.p.x = -0.1;
    let mut d = Body::new(v(0.02, 0.08, 0.), 1.8, WATER);
    d.p = v(-0.02, 0.02, 0.);
    let h = hit(&d, &a, &b, &c);
    assert!(h.t < 0.5 && h.side == 0.);
    press(&mut d, &mut a, &mut b, &mut c, &h, &mut sample);
    assert!(d.p.y >= RADIUS - 1e-6);

    // A collapsed edge with an orthogonal endpoint direction used to
    // alternate between opposite X corrections. Check a point inside
    // the radius and one already beyond the finite edge's reach.
    for (x, y) in [(0.05, 0.), (0.05, -1e-8), (0.05, 1e-8), (0.075, 0.)] {
        let mut c = b;
        let mut d = Body::new(v(0., RADIUS, 0.), 1.8, WATER);
        d.p = v(x, y, 0.);
        let h = hit(&d, &a, &b, &c);
        assert!(h.t == 0. && h.side == 0.);
        for _ in 0..4 {
            press(&mut d, &mut a, &mut b, &mut c, &h, &mut sample);
            let expected = if x < RADIUS { RADIUS } else { y };
            assert!(d.p.x == x && (d.p.y - expected).abs() < 1e-6);
        }
    }
}

fn rotating_segment() {
    let mut a = Body::new(v(-0.25, 0., 0.), 0., CLOTH);
    let mut b = Body::new(v(0.25, 0., 0.), 0., CLOTH);
    a.p = v(0., -0.25, 0.);
    b.p = v(0., 0.25, 0.);
    let mut c = b;
    let mut d = Body::new(v(0., RADIUS, 0.), 1.8, WATER);
    d.p = v(0., 0., 0.);
    let (t, wa, wb, wc, normal) = sweep(&d, &a, &b, &c, RADIUS);
    assert_eq!(t, 0.);
    let h = Touch { t, wa, wb, wc, normal, ..Touch::default() };
    let mut sample = ContactSample::default();
    project_face(&mut d, &mut a, &mut b, &mut c, &h, &mut sample);
    for _ in 0..4 {
        press(&mut d, &mut a, &mut b, &mut c, &h, &mut sample);
    }
    assert!((d.p.x * d.p.x + d.p.z * d.p.z).sqrt() >= RADIUS - 1e-6);
}

// The same normal can bind two different supports. The first
// projection alone would leave the center below the faster one.
fn parallel_segments() {
    // With lateral drift the second support passes the drop off-center,
    // so a later center crossing cannot repair a missed projection.
    for drift in [0., 1./256.] {
        let mut w = World::new();
        w.bodies[..SHEET].fill(Body::new(v(0., 0., 0.25), 0., CLOTH));
        for (a, b, c, from, to) in [(0, 1, NX, 2., -14.), (LOW, LOW - 1, LOW - NX, -3., 21.)] {
            let dx = if a == LOW { drift } else { 0. };
            for (k, z) in [(a, -0.25), (b, 0.25), (c, 0.25)] {
                w.bodies[k] = Body {
                    old: v(-dx, from / 256., z),
                    ..Body::new(v(7.*dx, to / 256., z), 0., CLOTH)
                };
            }
        }
        w.bodies.push(Body {
            old: v(0., RADIUS + 3./256., 0.),
            ..Body::new(v(0., RADIUS - 21./256., 0.), 1.8, WATER)
        });
        w.faces();
        assert_eq!(w.touches[0].t, 0.125);
        assert_eq!(w.touches[0].normal.y, 1.);
        assert!(w.ties[0].iter().any(|h| (h.t - 0.125).abs() <= f64::EPSILON && h.normal.y == 1.));
        w.resolve_faces();
        assert!(w.bodies[START].p.y >= RADIUS + 21./256. - 1e-6);
        assert_eq!(w.hits[0], 1);
    }
}

fn folded_neighbors() {
    let pin = |x, y, z| Body::new(v(x, y, z), 0., CLOTH);
    let mut w = World::new();
    // The floor catches the drop before its neighbor collapses
    // and stands up vertically. The final gap in x is already 0.095.
    w.bodies[..SHEET].fill(Body { old: v(0., -0.04, 0.), ..pin(0., 0.066, 0.) });
    w.bodies[0] = pin(-0.25, 0., 0.);
    w.bodies[1] = pin(0., 0., -0.25);
    w.bodies[NX] = pin(0., 0., 0.25);
    w.bodies.push(Body {
        old: v(-0.005, 0.0621, 0.),
        ..Body::new(v(0.095, 0.052, 0.), 1.8, WATER)
    });
    w.faces();
    w.resolve_faces();
    let p = w.bodies[START].p;
    assert!(p.x == 0.095 && (p.y - RADIUS).abs() < 1e-6);

    // A collapsed neighbor has two equally close exits. Only one
    // leads to the tilted face. Follow both branches past the tie.
    w.bodies[1..SHEET].fill(pin(0., 0., 0.25));
    for i in [1, 2, 2 * NX] {
        w.bodies[i] = pin(0., 0., -0.25);
    }
    w.bodies[NX + 2] = Body { old: v(0.25, 0., 0.25), ..pin(0.25, 0.0625, 0.25) };
    w.bodies[START] = Body {
        old: v(-0.02, 0.064, 0.),
        ..Body::new(v(0.08, 0.04, 0.), 1.8, WATER)
    };
    w.faces();
    w.resolve_faces();
    let p = w.bodies[START].p;
    assert!((p.y - 0.25 * p.x) / 1.0625_f32.sqrt() >= RADIUS - 1e-4);

    // All faces in eight rings tie. Visit the full neighborhood
    // without replacing the original or overflowing the queue.
    w.bodies[..SHEET].fill(pin(0., 0., 0.));
    w.bodies[START].p = v(0., 0.01, 0.);
    let first = Touch { a: A, b: A + 1, c: A + NX, ..Touch::default() };
    assert_eq!(w.slide(START, first).0.a, A);
}

fn rounded_first_strike() {
    // An initial rise below the impulse quantum is followed by a
    // separate, representable strike at the moving tip.
    let mut w = World::new();
    let edge = |z| Body {
        old: v(0., 0., z),
        ..Body::new(v(1./16., 1./33554432., z), 0., CLOTH)
    };
    w.bodies[..SHEET].fill(edge(0.25));
    w.bodies[1] = edge(0.);
    w.bodies[0] = Body {
        old: v(1./256., -1./256., 0.),
        ..Body::new(v(17./256., 7./256., 0.), 0., CLOTH)
    };
    w.bodies.push(Body::new(v(0., RADIUS, 0.), 1.8, WATER));
    w.faces();
    let t = w.touches[0].t;
    assert!(t > 0.19 && t < 0.191);
    w.resolve_faces();
    assert!(w.bodies[START].p.y > RADIUS + 0.001);
}

fn separating_overlap() {
    let pin = |old, p| Body { old, ..Body::new(p, 0., CLOTH) };
    let a = pin(v(0., 0.058, 0.), v(0.097, 0.1, 0.));
    let d = Body::new(V::default(), 1.8, WATER);
    // A starts inside and moves away. At half a tick every point
    // clears. BC can enter again before its midpoint reaches x = 0.
    for end in [0.0625, 0.065] {
        let edge = |z| pin(v(0.075, 0.058, z), v(-0.03, end, z));
        let (t, wa, wb, wc, _) = sweep(&d, &a, &edge(-0.25), &edge(0.25), RADIUS);
        if end == 0.0625 {
            assert!((t - 0.59245987).abs() < 1e-7);
            assert_eq!([wa, wb, wc], [0., 0.5, 0.5]);
        } else {
            assert!(t > 1.);
        }
    }
    // The signed numerator over the rotating face is
    // 1/8192 + t/256 - (3/32)t². It grows initially, then crosses
    // zero at 1/16, before the overlap could clear.
    let vertex = |x, z| Body { old: v(x, 0., z), ..Body::new(v(x, x, z), 0., CLOTH) };
    let (a, b, c) = (vertex(-0.25, 0.), vertex(0.25, -0.5), vertex(0.25, 0.5));
    for x in [3./32., -3./32.] {
        let old = v(0., 1./8192., 0.);
        let d = Body { old, ..Body::new(v(x, 33./8192., 0.), 1.8, WATER) };
        let t = sweep(&d, &a, &b, &c, RADIUS).0;
        assert!(if x > 0. { t == 0. } else { t > 1. }, "initial dip");
    }
}

fn around_a_wall() {
    // The first projection lifts both chords to R+3/256. The neighbor
    // then becomes closer, but only the lower chord crossed the first
    // face before its edge passed x=1/64 at t=3/5.
    for y in [0., 4.5] {
        let mut w = World::new();
        let at = |x: f32, y: f32, z: f32| v(x/64., y/64., z/64.);
        let pin = |old, p| Body { old, ..Body::new(p, 0., CLOTH) };
        w.bodies[..SHEET].fill(pin(at(4.5, 0., 0.), at(-1., 6., 0.)));
        w.bodies[0] = Body::new(v(0., 0., 0.), 0., CLOTH);
        for (i,z) in [(1,-16.), (NX,16.)] {
            w.bodies[i] = pin(at(4., 0., z), at(-1., 3., z));
        }
        let old = v(1./64., RADIUS, 0.);
        w.bodies.push(Body { old, ..Body::new(at(1., y, 0.), 1.8, WATER) });
        w.faces();
        assert_eq!(w.touches[0].t, 0.);
        w.resolve_faces();
        assert_eq!(w.hits[0], 1);
        let p = w.bodies[START].p;
        if y == 0. {
            assert!(-(3.*p.x + p.y) / 10_f32.sqrt() >= RADIUS - 1e-4, "held across seam");
        } else {
            assert!(p.x > 0. && p.y >= RADIUS + 3./256. - 1e-4, "clear seam");
        }
    }

    let pin = |x, y, z| Body::new(v(x, y, z), 0., CLOTH);
    let mut w = World::new();
    w.bodies[..SHEET].fill(pin(0., 0.25, 0.));
    w.bodies[0] = pin(-0.03, 0., -0.375);
    w.bodies[1] = pin(0., 0., 0.);
    w.bodies[NX] = pin(0., 0., 0.5);
    // Both paths round the rim at negative z. One stays clear,
    // the other approaches the wall from positive x.
    for x in [0.14, 0.04] {
        w.bodies.truncate(START);
        w.bodies.push(Body {
            old: v(-0.02, 0.0625, -0.135),
            ..Body::new(v(x, 0.05, 0.005), 1.8, WATER)
        });
        w.faces();
        assert_eq!(w.touches[0].a, 0);
        assert!(!w.slide(START, w.touches[0]).1, "past the rim");
        w.resolve_faces();
        let p = w.bodies[START].p;
        assert!((p.x - x.max(RADIUS)).abs() < 1e-6);
        assert!(p.z == 0.005 && (p.y - RADIUS).abs() < 1e-6);
    }
    // Now the drop actually crosses the neighboring wall at z = 0.
    w.bodies[0] = pin(-0.25, 0., 0.);
    w.bodies[1] = pin(0., 0., -0.25);
    w.bodies[NX] = pin(0., 0., 0.25);
    w.bodies[START] = Body {
        old: v(-0.09, 0.0625, 0.),
        ..Body::new(v(0.14, 0.05, 0.), 1.8, WATER)
    };
    w.faces();
    w.resolve_faces();
    let p = w.bodies[START].p;
    assert!(p.x <= -RADIUS + 1e-6 && p.y >= RADIUS - 1e-6);

    // With the inclined wall the floor and wall can have the same
    // closest point. Only the taller wall reaches the center at x=-y.
    // At x=-0.02 the foot stays inside the original floor triangle.
    for (height, x) in [(0.25, 0.08), (0.25, 0.04), (1./32., 0.08), (0.25, -0.02)] {
        w.bodies[2..SHEET].fill(pin(-height, height, 0.));
        w.bodies[NX] = pin(0., 0., 0.25);
        w.bodies[START] = Body {
            old: v(-0.18, 0.0625, 0.),
            ..Body::new(v(x, 0.05, 0.), 1.8, WATER)
        };
        w.hits[0] = 0;
        w.faces();
        assert_eq!(w.touches[0].a, 0);
        w.resolve_faces();
        let p = w.bodies[START].p;
        assert_eq!(w.hits[0], 1);
        assert!(p.y >= RADIUS - 1e-4);
        if height > RADIUS {
            assert!(-(p.x + p.y) / 2_f32.sqrt() >= RADIUS - 1e-4, "inclined wall");
        } else {
            assert_eq!(p.x, x);
        }
    }

    // In this narrower fold the first local solve brings the drop
    // back to the right side but leaves it inside the wall's radius.
    w.bodies[2..SHEET].fill(pin(-0.25, 5./32., 0.));
    w.bodies[NX] = pin(0., 0., 0.25);
    w.bodies[START] = Body {
        old: v(-15./64., 1./16., 0.),
        ..Body::new(v(-1./16., 0.05, 0.), 1.8, WATER)
    };
    w.faces();
    w.resolve_faces();
    let p = w.bodies[START].p;
    assert!(p.y >= RADIUS - 1e-4 && -(5. * p.x + 8. * p.y) / 89_f32.sqrt() >= RADIUS - 1e-4,
        "narrow wall");

    // The shared closest point is now a vertex. At x = -y the
    // first chord hits the wall and the other has passed the rim.
    w.bodies[2..SHEET].fill(pin(-0.25, 0.25, 0.));
    w.bodies[NX] = pin(0., 0., 0.25);
    for z in [0.26, 0.4375] {
        w.bodies[START] = Body {
            old: v(-0.18, 0.0625, 0.),
            ..Body::new(v(0.08, 0.05, z), 1.8, WATER)
        };
        w.faces();
        w.resolve_faces();
        let p = w.bodies[START].p;
        assert!(p.y >= RADIUS - 1e-4);
        if z == 0.26 {
            assert!(-(p.x + p.y) / 2_f32.sqrt() >= RADIUS - 1e-4, "wall vertex");
        } else {
            assert_eq!(p.x, 0.08);
        }
    }
    // A crossed wall can be across a different edge from the
    // closest floor point at the corrected endpoint.
    for z in [-0.24, 0.24] {
        let mut w = World::new();
        w.bodies[..SHEET].fill(pin(-0.25, 0.25, 0.));
        w.bodies[0] = pin(-0.25, 0., 0.);
        w.bodies[1] = pin(0., 0., -0.25);
        w.bodies[NX] = pin(0., 0., 0.25);
        let old = v(-0.18, 0.0625, 0.);
        w.bodies.push(Body { old, ..Body::new(v(-0.02, 0.05, z), 1.8, WATER) });
        w.faces();
        w.resolve_faces();
        let p = w.bodies[START].p;
        assert!(-(p.x + p.y) / 2_f32.sqrt() >= RADIUS - 1e-4, "other edge");
    }

    // A short wall ends below the lifted center. The tip must
    // project radially and a clear path must remain unchanged.
    for x in [-0.02, -7./128.] {
        let mut w = World::new();
        w.bodies[..SHEET].fill(pin(0., 1./32., 0.));
        w.bodies[0] = pin(-0.25, 0., 0.);
        w.bodies[1] = pin(0., 0., -0.25);
        w.bodies[NX] = pin(0., 0., 0.25);
        let old = v(-0.09, 0.0625, 0.);
        w.bodies.push(Body { old, ..Body::new(v(x, 0.05, 0.), 1.8, WATER) });
        w.faces();
        w.resolve_faces();
        let p = w.bodies[START].p;
        let gain = (RADIUS / x.hypot(RADIUS - 1./32.)).max(1.);
        assert!((p.x - x*gain).abs() < 1e-6 && p.y >= RADIUS - 1e-6, "short wall");
    }
}

fn turning_segment() {
    // The segment turns more than 90 degrees through the center.
    // The incoming normal at the end is (-0.8, -0.6, 0).
    let mut w = World::new();
    let mut b = Body::new(v(0.25, 0., 0.), 0., CLOTH);
    b.p = v(-0.1875, 0.25, 0.);
    w.bodies[..SHEET].fill(b);
    w.bodies[0] = Body::new(V::default(), 0., CLOTH);
    for dx in [1./64., 3./64.] {
        w.bodies.truncate(START);
        w.bodies.push(Body {
            old: v(0., RADIUS, 0.),
            ..Body::new(v(dx, RADIUS, 0.), 1.8, WATER)
        });
        w.faces();
        w.resolve_faces();
        let p = w.bodies[START].p;
        assert!(-0.8 * p.x - 0.6 * p.y >= RADIUS - 1e-6);
    }

    // After the vertical projection, the signed area in the xy
    // plane is proportional to 1 - 9t + 10t². Both roots are on
    // the segment. Repeating the projection must not alternate sides.
    let mut b = Body::new(v(1./16., 0., 0.), 0., CLOTH);
    b.p = v(-0.5, 5./8., 0.);
    w.bodies[1..SHEET].fill(b);
    w.bodies[START] = Body {
        old: v(0., RADIUS, 0.),
        ..Body::new(v(-RADIUS, 0., 0.), 1.8, WATER)
    };
    w.faces();
    let h = w.touches[0];
    assert!(w.resolve_touch(START, h, true));
    for _ in 0..7 {
        w.resolve_touch(START, h, false);
        let p = w.bodies[START].p;
        assert!((-5. * p.x - 4. * p.y) / 41_f32.sqrt() >= RADIUS - 1e-6, "two crossings");
    }
    // The same two crossings occur while the triangle is still open.
    // Its signed volume has an extra factor (1-t) from the closing base.
    w.bodies[1].old.z = -1./16.;
    w.bodies[NX].old.z = 1./16.;
    w.bodies[START].p = v(-RADIUS, 0., 0.);
    w.faces();
    let h = w.touches[0];
    assert!(w.resolve_touch(START, h, true));
    for _ in 0..7 {
        w.resolve_touch(START, h, false);
        let p = w.bodies[START].p;
        assert!((-5.*p.x - 4.*p.y) / 41_f32.sqrt() >= RADIUS - 1e-6, "closing base");
    }

    // A collapsed segment and the open triangle have the same
    // transverse crossing at z=0. The initial lift erases it.
    let pin = |old, p| Body { old, ..Body::new(p, 0., CLOTH) };
    w.bodies[1..SHEET].fill(pin(v(4./64., 0., 0.), v(-2./64., 4./64., 0.)));
    for end in [-1.0_f32, 4.5] {
        let old = v(1./64., RADIUS, 0.);
        w.bodies[START] = Body { old, ..Body::new(v(1./64., end/64., 0.), 1.8, WATER) };
        w.faces();
        w.resolve_faces();
        let p = w.bodies[START].p;
        let gap = -(2.*p.x + p.y) / 5_f32.sqrt();
        assert!(gap * -end.signum() >= RADIUS - 1e-4, "segment lift");
    }

    // At 7/10 the two tips coincide. The rising one supplies nine
    // times the normal speed even if its position rounds just below.
    let path = |dx: f32, k: f32| pin(v(-7./32. + dx, -7.*k/1024., 0.), v(3./32. + dx, 3.*k/1024., 0.));
    let d = Body::new(v(0., RADIUS, 0.), 1.8, WATER);
    let (t, _, _, wc, _) = sweep(&d, &path(0., 1.), &path(0.25, 1.), &path(0., 9.), RADIUS);
    assert!((t - 0.7).abs() < 1e-10 && wc > 0.9999, "coincident tips");

    // All three meet at the same nonbinary time. Permuting their
    // order must leave the fastest corner with the full reaction.
    let corner = |p: V| pin(p * (-7./1024.), p * (3./1024.));
    let tips = [corner(v(0., 1., 0.)), corner(v(9., 9., 0.)), corner(v(0., 1., 9.))];
    for i in 0..3 {
        for j in 0..3 {
            if i == j { continue; }
            let k = 3 - i - j;
            let (t, x, y, z, _) = sweep(&d, &tips[i], &tips[j], &tips[k], RADIUS);
            let weight = if i == 1 { x } else if j == 1 { y } else { z };
            assert!((t - 0.7).abs() < 1e-10 && weight == 1., "complete collapse");
        }
    }
}

fn all_grid_faces() {
    // One drop per square. Alternate the two halves and the approach
    // direction, reusing all slots. Each path hits a unique interior.
    let mut w = World::new();
    for k in 0..SHEET {
        let x = (k % NX) as f32 * 0.25 - 4.5;
        let z = (k / NX) as f32 * 0.25 - 3.5;
        w.bodies[k] = Body { old: v(x, -0.02, z), ..Body::new(v(x, 0.02, z), 0., CLOTH) };
    }
    for (offset, sign) in [(0.0625, 1.), (0.1875, -1.)] {
        w.bodies.truncate(START);
        let mut expected = Vec::new();
        for k in 0..SHEET - NX {
            if k % NX == NX - 1 { continue; }
            let p = w.bodies[k].p + v(offset, 0., offset);
            w.bodies.push(Body {
                old: v(p.x, sign * 0.15, p.z),
                ..Body::new(v(p.x, -sign * 0.15, p.z), 1.8, WATER)
            });
            expected.push(if sign > 0. { [k, k + 1, k + NX] } else { [k + 1, k + NX, k + NX + 1] });
        }
        w.faces();
        for (i, triangle) in expected.into_iter().enumerate() {
            let hit = w.touches[i];
            assert!(hit.t > 0. && hit.t < 1.);
            assert_eq!([hit.a, hit.b, hit.c], triangle);
            assert!(w.ties[i].is_empty());
        }
    }
}

fn rotating_entry() {
    // The leading vertex is still below zero at t=1/2. Rotation
    // brings the face to the sphere well before a rival at t=0.51.
    let pin = |old, p| Body { old, ..Body::new(p, 0., CLOTH) };
    let d = Body::new(v(0., RADIUS, 0.), 1.8, WATER);
    let dy = 2_f32.powi(-44);
    let a = pin(v(0., -17.*dy, 0.), v(0., 15.*dy, 0.));
    let edge = |z| pin(v(1./32., -1./16., z), v(1./32., 1./16., z));
    let t = sweep(&d, &a, &edge(-0.125), &edge(0.125), RADIUS).0;
    let flat = |x, z| pin(v(x, -0.051, z), v(x, 0.049, z));
    let rival = sweep(&d, &flat(-1., -1.), &flat(1., -1.), &flat(0., 1.), RADIUS).0;
    assert!((rival - 0.51).abs() < 1e-6);
    assert!(t > 0.5 && t < 0.500001 && t < rival, "rotating entry");
}

fn crossing_parity() {
    let pin = |old, p| Body { old, ..Body::new(p, 0., CLOTH) };
    // The center volume has factors (1-2t)² and (1-1.5t).
    // The first is a touch. The sign change misses the finite face.
    let vertex = |x, z| pin(v(x, z, 0.), v(-3.*x - z/4., -z/2., -4.*x));
    let d = Body { old: v(0., 0., RADIUS), ..Body::new(v(RADIUS, 0., RADIUS), 1.8, WATER) };
    for side in [1., -1.] {
        let a = vertex(-side/4., -1./128.);
        let b = vertex(side/4., -1./128.);
        let c = vertex(0., 1./128.);
        let h = Touch { side, ..Touch::default() };
        assert_eq!(crossed_side(&d, &a, &b, &c, &h), 0., "finite graze");
    }

    // At half a tick A meets C and the drop passes through AB.
    // The triangle closes again at the end of the tick.
    let at = |x, y, z| v(x, y, z) * (1./256.);
    let a = pin(at(15., 0., 0.), at(15., 0., 8.));
    let b = pin(at(16., 0., -16.), at(-46., 0., 8.));
    let c = pin(at(16., 0., 0.), at(14., 0., 8.));
    let d = Body { old: at(0., 4., 0.), ..Body::new(at(0., -4., 0.), 1.8, WATER) };
    assert!(segment_crossing(&d, &a, &b, &c, 0.).is_some_and(|n| n.y > 0.), "two closures");
}

fn adjacent_impulses() {
    let pin = |x, y, z| Body::new(v(x, y, z), 0., CLOTH);
    let mut w = World::new();
    let h = 1./32.;
    w.bodies[..SHEET].fill(pin(-h, h, 0.));
    w.bodies[0] = pin(-0.25, 0., 0.);
    w.bodies[1] = pin(0., 0., -0.25);
    w.bodies[NX] = pin(0., 0., 0.25);
    w.bodies.push(Body {
        old: v(-0.18, 0.0625, 0.),
        ..Body::new(v(-0.02, 0.05, 0.), 1.8, WATER)
    });
    w.faces();
    w.resolve_faces();
    let q = w.bodies[START].p;
    assert!(q.x > -0.02 && (q.x + h).hypot(q.y - h) >= RADIUS - 1e-4, "over the tip");

    // After the lift, the first wall has less than a unit of
    // impulse. The second still needs to push the drop along x.
    w.bodies[..SHEET].fill(pin(0., 0.25, 0.));
    w.bodies[0] = pin(0.25, 0., 0.25);
    w.bodies[1] = pin(0., 0., 0.25);
    w.bodies[NX] = pin(0.25, 0., 0.);
    w.bodies[NX+1] = pin(0., 0., 0.);
    w.bodies[START] = Body {
        old: v(0.09375, 0.0625, 0.09375),
        ..Body::new(v(0.03125, 0.05, RADIUS - 2_f32.powi(-25)), 1.8, WATER)
    };
    w.faces();
    w.resolve_faces();
    let p = w.bodies[START].p;
    assert!(p.x.min(p.y).min(p.z) >= RADIUS - 1e-4, "second wall");

    // The closest floor point moves onto AC while the center
    // remains above the finite interior of the wall along BC.
    w.bodies[0] = pin(-8./64., 0., -0.25);
    w.bodies[1] = pin(0., 0., -0.25);
    w.bodies[NX] = pin(0., 0., 0.25);
    w.bodies[NX+1] = pin(0., 0.25, 0.);
    w.bodies[START] = Body {
        old: v(-4.25/64., 4./64., -2./64.),
        ..Body::new(v(-3.5/64., 3./64., 4./64.), 1.8, WATER)
    };
    w.faces();
    w.resolve_faces();
    assert!(-w.bodies[START].p.x >= RADIUS - 1e-4, "wall beyond floor edge");
}

// A drop rests on one part of the sheet and slides into another part that
// stands in its way. The wall's vertices are at the far end of the grid.
fn second_face() {
    for last in [false, true] {
        let index = |i| if last { LOW - i } else { i };
        for sx in [1., -1.] {
            let pin = |x: f32, y: f32, z: f32| Body::new(v(sx*x/64., y/64., z/64.), 0., CLOTH);
            for depth in [0., 1e-6, 1e-3] {
                for reach in [0.06, 0.12, 0.24] {
                    let mut w = World::new();
                    w.bodies[..SHEET].fill(pin(0., -16., 0.));
                    for (i, p) in [(0, pin(-32., 0., -16.)), (1, pin(32., 0., -16.)), (NX, pin(0., 0., 32.))] {
                        w.bodies[index(i)] = p;
                    }
                    for (i, p) in [(0, pin(0., -8., -16.)), (1, pin(0., 24., -16.)), (NX, pin(0., -8., 24.))] {
                        w.bodies[index(LOW - i)] = p;
                    }
                    let y = RADIUS - depth;
                    w.bodies.push(Body { old: v(sx*0.09, y, 0.), ..Body::new(v(sx*(0.09 - reach), y, 0.), 1.8, WATER) });
                    w.faces();
                    w.resolve_faces();
                    let p = w.bodies[START].p;
                    assert!(p.x*sx >= RADIUS - 1e-4 && p.y >= RADIUS - 1e-4, "wall behind a floor");
                    assert_eq!(w.hits[0], 1, "one drop, two faces");
                }
            }
        }
    }
}

// Folds that stand in a drop's way after its first impact. It has to end
// clear of every face, without a straight path through one.
fn passed_folds() {
    let k = 5*NX + 5;
    let folds = |corners: [[i32; 3]; 3], old, new| {
        let base = [(k, [-8, 0, -8]), (k + 1, [8, 0, -8]), (k + NX, [-8, 0, 8])];
        let corners = [k + NX + 1, k + NX - 1, k - NX + 1].into_iter().zip(corners);
        let points: Vec<_> = base.into_iter().chain(corners).collect();
        let faces = [[k, k + 1, k + NX], [k + 1, k + NX, k + NX + 1], [k, k + NX - 1, k + NX], [k - NX + 1, k, k + 1]];
        in_front(&points, &faces, old, new)
    };
    // This needs three sweeps.
    assert!(folds([[6, 9, -11], [13, 6, 0], [-2, 4, -9]], [-4, 6, -5], [7, -1, -8]), "seam before a fold");
    // Four sweeps still let this drop through.
    assert!(folds([[-11, 4, 8], [0, 1, -6], [-9, 6, -13]], [-3, 6, -2], [2, -5, -6]), "fold after fold");
    // The second face only clips the path, and hides a third.
    assert!(folds([[2, 7, 6], [3, 5, 1], [3, 2, 9]], [1, 6, -6], [9, -6, 4]), "fold behind a rim");
    // A correction makes the drop reach a known face sooner.
    assert!(folds([[10, 3, -4], [-11, 9, 10], [-4, 4, 9]], [0, 8, -3], [-11, 3, 9]), "earlier on a new path");
    // Two faces share just a vertex. One touches the drop there, then strikes it.
    let ring = [k + 1, k + NX, k + NX - 1, k - 1, k - NX, k - NX + 1];
    let around = [[5, 3, 2], [9, 15, 8], [-5, 10, 6], [-6, 14, -2], [-4, -4, -6], [4, 8, -4]];
    let points: Vec<_> = std::iter::once((k, [0; 3])).chain(ring.into_iter().zip(around)).collect();
    let faces = [[k, k + 1, k + NX], [k, k + NX - 1, k + NX], [k - 1, k, k + NX - 1],
                 [k - NX, k - 1, k], [k - NX, k - NX + 1, k], [k - NX + 1, k, k + 1]];
    assert!(in_front(&points, &faces, [-1, 11, -4], [2, -3, 8]), "strike after a shared vertex");
}

fn in_front(points: &[(usize, [i32; 3])], faces: &[[usize; 3]], old: [i32; 3], new: [i32; 3]) -> bool {
    let at = |[x, y, z]: [i32; 3]| v(x as f32/64., y as f32/64., z as f32/64.);
    let mut w = World::new();
    w.bodies[..SHEET].fill(Body::new(v(0., -1.5, 0.), 0., CLOTH));
    for &(i, p) in points { w.bodies[i] = Body::new(at(p), 0., CLOTH); }
    w.bodies.push(Body { old: at(old), ..Body::new(at(new), 1.8, WATER) });
    w.faces();
    w.resolve_faces();
    let (from, to) = (wide(at(old)), wide(w.bodies[START].p));
    faces.iter().all(|f| {
        let [a, b, c] = f.map(|i| wide(w.bodies[i].p));
        let q = nearest(a - to, b - to, c - to).0;
        let n = (b - a).cross(c - a);
        let (start, end) = (n.dot(from - a), n.dot(to - a));
        let cut = from + (to - from) * (start / (start - end));
        let beside = [(a, b), (b, c), (c, a)].iter().any(|&(e, f)| (f - e).cross(cut - e).dot(n) < 0.);
        q.dot(q).sqrt() >= RADIUS as f64 - 1e-4 && (start * end > 0. || beside)
    })
}

// Faces that start inside the sphere, clear it and come back. The roots of
// their polynomials round to times when the face is still just outside.
fn thin_returns() {
    let at = |[x, y, z]: [i32; 3]| v(x as f32/64., y as f32/64., z as f32/64.);
    let face = |old: [[i32; 3]; 3], new: [[i32; 3]; 3]| [0, 1, 2].map(|i| Body {
        old: at(old[i]), ..Body::new(at(new[i]), 0., CLOTH)
    });
    let d = Body::new(V::default(), 1.8, WATER);
    let [a, b, c] = face([[11, 11, -20], [-8, 8, 14], [-2, -17, 6]], [[-3, -5, 0], [9, -3, -6], [4, 5, -6]]);
    let t = sweep(&d, &a, &b, &c, RADIUS).0;
    assert!((t - 0.806860).abs() < 1e-6, "return of a face");
    for (time, old, new) in [
        (0.730312, [[8, 5, 3], [-13, -8, 19], [-16, -6, -13]], [[-8, 11, -9], [1, 2, -1], [2, 10, 3]]),
        (0.899948, [[12, -6, -10], [21, -15, 6], [-12, 11, 9]], [[3, 2, 2], [-1, 7, 1], [6, 0, -1]]),
    ] {
        let [a, b, c] = face(old, new);
        let t = after_graze(&d, &a, &b, &c, Touch { a: 0, b: 1, c: 2, ..Touch::default() }).map(|h| h.t);
        assert!(t.is_some_and(|t| (t - time).abs() < 1e-6), "strike after a cleared overlap");
    }
}

// The drop goes through a face that closes to a segment at t=1, and comes
// back through its plane beyond the rim. It has to stay on its first side.
fn back_around_the_rim() {
    let at = |[x, y, z]: [i32; 3]| v(x as f32/64., y as f32/64., z as f32/64.);
    let mut w = World::new();
    w.bodies[..SHEET].fill(Body::new(v(0., 9., 0.), 0., CLOTH));
    for (i, old, new) in [(0, [2, 6, 14], [3, 4, 1]), (1, [16, -12, 1], [-9, 0, -3]), (NX, [-11, -8, -2], [0, 3, 0])] {
        w.bodies[i] = Body { old: at(old), ..Body::new(at(new), 0., CLOTH) };
    }
    w.bodies.push(Body::new(V::default(), 1.8, WATER));
    let segment = |w: &World, p: V| {
        let [x, y, z] = [0, 1, NX].map(|i| wide(w.bodies[i].p) - wide(p));
        nearest(x, y, z).0
    };
    let near = segment(&w, V::default());
    w.faces();
    w.resolve_faces();
    let end = segment(&w, w.bodies[START].p);
    assert!(end.dot(end).sqrt() >= RADIUS as f64 - 1e-4 && end.dot(near) > 0., "back around the rim");
}

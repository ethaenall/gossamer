// node tools/rebound.mjs --energy. Sample the solver at each kick, before
// moving on to the next one. All energies are divided by the body's weight.
#![allow(dead_code)]
include!("../.build/verification/rules.rt");
include!("../.build/verification/sweep.rt");
include!("../ocean/sea.rt");

fn squared(field: &[i32]) -> f64 {
    field.iter().map(|&h| (h as f64).powi(2)).sum()
}

// Keep only the columns in the sphere's vertical projection.
struct Column {
    index: usize,
    half: f64,
    height: i32,
    last_head: f64,
    last_error: f64,
}

fn trace(n: usize, x: f32, density: f32, refinement: usize) -> (f32, f64) {
    let mut sea = Sea::new(n, 4.0, x, 16.0);
    sea.body = Some(Floating { density, speed: 0.0 });
    sea.substeps *= refinement;
    let dx = SIDE / n as f32;
    let dt = 1.0 / (HZ * sea.substeps as f32);
    let gain = (SPEED * dt / dx).powi(2);
    let keep = 1.0 - 0.48 * dt;
    let coord = |i: usize| (i as f64 + 0.5 - n as f64 / 2.0) * dx as f64;
    let radius2 = (sea.radius as f64).powi(2);
    let mut columns = Vec::new();
    for k in 0..n * n {
        let r2 = (coord(k % n) - x as f64).powi(2) + coord(k / n).powi(2);
        if r2 < radius2 {
            columns.push(Column {
                index: k,
                half: (radius2 - r2).sqrt(),
                height: 0,
                last_head: 0.0,
                last_error: 0.0,
            });
        }
    }
    let mass = density as f64 * 2.0 * columns.iter().map(|c| c.half).sum::<f64>();
    let scale = 0.5 / (mass * (Q as f64).powi(2));
    let flux_scale = scale / gain as f64;
    let release = sea.y;
    let mut east = sea.east.clone();
    let mut south = sea.south.clone();
    let (mut damping, mut rounding, mut peak) = (0.0, 0.0, 0.0_f64);
    let mut patch_work = 0.0;
    let mut rebound = f32::NEG_INFINITY;
    let mut stage = 0;
    println!("{n}² x={x} density={density} substeps={}", sea.substeps);
    println!("event     tick   gravity  kinetic     wave   coupled   damping  rounding    patch work     error");
    // One kick past the last sample gives the second half-step velocity there.
    let end = 720 * sea.substeps;
    for step in 0..=end {
        let y = sea.y;
        let v = sea.body.as_ref().unwrap().speed;
        let h2 = squared(&sea.h);
        east.copy_from_slice(&sea.east);
        south.copy_from_slice(&sea.south);
        for c in &mut columns {
            c.height = sea.h[c.index];
        }
        sea.advance_substeps(1);
        assert_eq!(sea.h.iter().map(|&h| h as i64).sum::<i64>(), 0);

        let (mut cross, mut next_damping, mut next_rounding) = (0.0, 0.0, 0.0);
        let mut face = |i: usize, j: usize, before: i32, after: i32| {
            let dh = sea.head[i] - sea.head[j];
            let a = before as f64;
            let b = after as f64;
            let drag = (keep as f64 - 1.0) * a;
            // Check both truncated products before attributing the difference to rounding.
            let flow = (keep * before as f32) as i64 + (gain * dh as f32) as i64;
            assert_eq!(after as i64, flow);
            let round = b - keep as f64 * a - gain as f64 * dh as f64;
            cross += a * b;
            // Split the work of this kick between the adjoining drifts.
            damping += flux_scale * a * drag;
            rounding += flux_scale * a * round;
            next_damping += flux_scale * b * drag;
            next_rounding += flux_scale * b * round;
        };
        for i in 0..n * n {
            if i % n + 1 < n {
                face(i, i + 1, east[i], sea.east[i]);
            }
            if i + n < n * n {
                face(i, i + n, south[i], sea.south[i]);
            }
        }

        let speed = if step == 0 {
            0.0
        } else {
            0.5 * (v + sea.body.as_ref().unwrap().speed)
        };
        let kinetic = speed * speed / (2.0 * sea.gravity as f64);
        let wave = scale * h2 + flux_scale * cross;
        let mut buoyancy = 0.0;
        for c in &mut columns {
            // Integrate the clipped chord independently of the solver's lift.
            let wet = (c.half - y).clamp(0.0, 2.0 * c.half);
            buoyancy += wet * (c.half - y - wet * 0.5);

            // A change in the patch's quantization error does work against
            // the mean of the two heads (difference of squares).
            let t = (c.half * c.half - y * y).max(0.0) / radius2;
            let ideal = 2.2 * sea.radius as f64 * t * t;
            let head = sea.head[c.index] as f64 / Q as f64;
            let delta = head - c.height as f64 / Q as f64 - ideal;
            patch_work += (head + c.last_head) * (delta - c.last_error) / (2.0 * mass);
            c.last_head = head;
            c.last_error = delta;
        }
        let coupled = buoyancy / mass + scale * (squared(&sea.head) - h2);
        let combined = y + kinetic + wave + coupled - release - damping - rounding;
        let error = combined - patch_work;
        assert!(
            combined.abs() < 0.02 && error.abs() < 0.02,
            "step {step}, energy error {error}, including patch rounding {combined}"
        );
        peak = peak.max(error.abs());
        let event = match stage {
            0 if y < sea.radius as f64 => "entry",
            1 if y < 0.0 => "down",
            2 if speed >= 0.0 => "bottom",
            3 if y >= 0.0 => "exit",
            4 if speed <= 0.0 => "apex",
            _ if step == end => "end",
            _ => "",
        };
        if !event.is_empty() {
            let tick = step as f64 / sea.substeps as f64;
            println!("{event:6} {tick:7.2} {y:9.4} {kinetic:8.4} {wave:8.4} {coupled:9.4} {damping:9.4} {rounding:9.4} {patch_work:13.7} {error:9.5}");
            stage += 1;
        }
        if step % sea.substeps == 0 && (y < 0.0 || rebound.is_finite()) {
            rebound = rebound.max(y as f32);
        }
        damping += next_damping;
        rounding += next_rounding;
    }
    assert_eq!(stage, 6);
    assert!(rebound > 0.0 && rebound <= release as f32 + 0.05);
    println!("rebound {rebound:.6}, peak absolute energy error {peak:.6}");
    (rebound, peak)
}

fn submerged() {
    // A neutral body stays at rest. Nearby densities must move, even with
    // the entire sphere still below the mean plane.
    for density in [0.98, 1.0, 1.02] {
        let mut sea = Sea::new(128, 4.0, 0.0, 16.0);
        sea.body = Some(Floating { density, speed: 0.0 });
        sea.y = -6.0;
        let ticks = if density == 1.0 { 720 } else { 120 };
        for i in 1..=ticks {
            sea.advance();
            let t = i as f64 / HZ as f64;
            let expected = -6.0 + 0.5 * sea.gravity as f64 * (1.0 / density as f64 - 1.0) * t * t;
            assert!((sea.y - expected).abs() < 1e-6);
            assert!(sea.h.iter().all(|&h| h == 0));
        }
        println!(
            "submerged density={density} at tick {ticks}, y={:.6}, water still",
            sea.y
        );
    }
}

fn main() {
    let mut args = std::env::args().skip(1);
    let n = args.next().unwrap().parse().unwrap();
    let x = args.next().unwrap().parse().unwrap();
    let density = args.next().unwrap().parse().unwrap();
    let expected: f32 = args.next().unwrap().parse().unwrap();
    let (rebound, peak) = trace(n, x, density, 1);
    assert_eq!(rebound, expected, "compare with the WebAssembly rebound");
    if n == 128 {
        let (_, fine) = trace(n, x, density, 2);
        assert!(fine < peak / 2.0, "peak error {peak} at dt, {fine} at dt/2");
        submerged();
    }
}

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

fn main() {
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
            r#"{{"face0":{:?},"face1":{:?},"drop0":{:?},"drop1":{:?},"actualFace":{:?},"actualDrop":{:?}}}"#,
            start,
            face(&control),
            xyz(water.p),
            xyz(free.bodies[START].p),
            face(&together),
            xyz(together.bodies[START].p)
        );
    }
}

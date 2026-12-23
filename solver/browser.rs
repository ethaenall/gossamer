// Single-threaded WebAssembly boundary. No JS-owned pointers enter the module.
use std::cell::RefCell;
include!("../.build/verification/rules.rt");
include!("world.rt");
include!("contact.rt");

thread_local! { static SIM: RefCell<World> = RefCell::new(World::new()); }
#[no_mangle]
pub fn reset() {
    SIM.with(|s| *s.borrow_mut() = World::new());
}
#[no_mangle]
pub fn tick(rate: f32, lift: f32, comb: f32, tension: f32, x: f32, z: f32) {
    SIM.with(|s| s.borrow_mut().step(rate, lift, comb, tension, x, z));
}
#[no_mangle]
pub fn grab(index: usize, x: f32, y: f32, z: f32) {
    SIM.with(|s| {
        let mut w = s.borrow_mut();
        w.grab = index;
        w.target = v(x, y, z);
    });
}
#[no_mangle]
pub fn read() -> *const f32 {
    SIM.with(|s| {
        let mut w = s.borrow_mut();
        w.write();
        w.output.as_ptr()
    })
}
#[no_mangle]
pub fn stat(id: usize) -> u32 {
    SIM.with(|s| {
        let w = s.borrow();
        match id {
            0 => NX as u32,
            1 => NZ as u32,
            2 => STRANDS as u32,
            3 => POINTS as u32,
            4 => w.bodies.len() as u32,
            5 => w.emitted,
            6 => w.drained,
            7..=9 => w.hits[id - 7],
            10 => w.ticks,
            11 => LIMIT as u32,
            12 => w.recycled,
            // Only pass admissible arguments to the proved subtraction.
            13 if w.drained <= w.emitted && w.recycled <= w.emitted - w.drained => {
                remaining(w.emitted, w.drained, w.recycled)
            }
            13 => u32::MAX,
            _ => 0,
        }
    })
}
#[no_mangle]
pub fn nozzle(axis: usize) -> f32 {
    SIM.with(|s| {
        let n = s.borrow().nozzle;
        [n.x, n.y, n.z][axis]
    })
}

// IDs 0..4 are exact integers here. A zero normal means no eligible contact.
#[no_mangle]
pub fn contact(id: usize) -> f32 {
    SIM.with(|s| {
        let sample = &s.borrow().sample;
        match id {
            0 => sample.normal as f32,
            1 => sample.drag as f32,
            2 => sample.first as f32,
            3 => sample.second as f32,
            4 => sample.other as f32,
            5 => sample.point.x,
            6 => sample.point.y,
            _ => sample.point.z,
        }
    })
}

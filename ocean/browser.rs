// The shared file also contains four mesh and accounting functions used only by Catch the Spill.
#![allow(dead_code)]
use std::cell::RefCell;
include!("../.build/verification/rules.rt");
include!("sea.rt");
thread_local! { static SEA: RefCell<Option<Sea>> = const { RefCell::new(None) }; }

// Reject invalid setups before allocating. No caller-provided memory addresses.
#[no_mangle]
pub fn init(n: usize, radius: f32, x: f32, gravity: f32) -> bool {
    if !(64..=1024).contains(&n)
        || !(0.0..=6.0).contains(&radius)
        || !(-12.0..=12.0).contains(&x)
        || !(8.0..=32.0).contains(&gravity)
    {
        return false;
    }
    SEA.with(|s| {
        let mut state = s.borrow_mut();
        state.take();
        *state = Some(Sea::new(n, radius, x, gravity));
    });
    true
}
#[no_mangle]
pub fn init_floating(n: usize, radius: f32, x: f32, gravity: f32, density: f32) -> bool {
    if !(0.1..=4.0).contains(&density) || radius < 1.0 || !init(n, radius, x, gravity) {
        return false;
    }
    SEA.with(|s| {
        s.borrow_mut().as_mut().unwrap().body = Some(Floating { density, speed: 0.0 });
    });
    true
}
#[no_mangle]
pub fn immersion() -> f32 {
    SEA.with(|s| {
        let state = s.borrow();
        let sea = state.as_ref().unwrap();
        sea.immersion(SIDE / sea.n as f32)
    })
}
#[no_mangle]
pub fn step() {
    SEA.with(|s| s.borrow_mut().as_mut().unwrap().advance());
}
#[no_mangle]
pub fn moon() -> f32 {
    SEA.with(|s| s.borrow().as_ref().unwrap().y as f32)
}
#[no_mangle]
pub fn heights() -> *const i32 {
    SEA.with(|s| s.borrow().as_ref().unwrap().h.as_ptr())
}

mod adaptive {
    use super::{push, pull};
    include!("adaptive.rt");
}

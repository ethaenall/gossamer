// The shared file also contains four mesh and accounting functions used only by Catch the Spill.
#![allow(dead_code)]
use std::cell::RefCell;
include!("../.build/verification/rules.rt");
include!("../.build/verification/sweep.rt");
include!("sea.rt");
include!("spray.rt");
thread_local! { static SEA: RefCell<Option<Sea>> = const { RefCell::new(None) }; }

// Reject invalid setups before allocating. No caller-provided memory addresses.
#[no_mangle]
pub fn init(n: usize, radius: f32, x: f32, gravity: f32) -> bool {
    init_tank(n, radius, x, gravity, false)
}

fn init_tank(n: usize, radius: f32, x: f32, gravity: f32, spray: bool) -> bool {
    if !(64..=1024).contains(&n)
        || !(0.0..=6.0).contains(&radius)
        || !(-12.0..=12.0).contains(&x)
        || !(8.0..=32.0).contains(&gravity)
    {
        return false;
    }
    SEA.with(|s| {
        let mut state = s.borrow_mut();
        SPRAY.with(|s| s.borrow_mut().reset(0));
        state.take();
        *state = Some(Sea::tank(n, radius, x, gravity, spray));
    });
    true
}
// The full contracted sweep is also available for direct comparisons.
#[no_mangle]
pub fn init_reference(n: usize, radius: f32, x: f32, gravity: f32) -> bool {
    if !init(n, radius, x, gravity) {
        return false;
    }
    SEA.with(|s| s.borrow_mut().as_mut().unwrap().reference = true);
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
    SEA.with(|s| {
        let mut state = s.borrow_mut();
        let sea = state.as_mut().unwrap();
        SPRAY.with(|p| {
            let mut spray = p.borrow_mut();
            if spray.slots.is_empty() {
                sea.advance();
            } else {
                for _ in 0..sea.substeps {
                    spray.substep(sea);
                }
            }
        });
    });
}

// Expose the same clock at its finest resolution for the landing trace.
#[no_mangle]
pub fn substep() {
    SEA.with(|s| SPRAY.with(|p| p.borrow_mut().substep(s.borrow_mut().as_mut().unwrap())));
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

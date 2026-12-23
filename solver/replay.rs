fn main() {
    let mut w = World::new();
    let mut checksum = 0u64;
    for t in 0..720 {
        w.step(
            if t < 135 { 0.0 } else { 210.0 },
            if t >= 360 { 1.0 } else { 0.0 },
            if t >= 540 { 1.0 } else { 0.0 },
            0.5,
            0.06,
            -0.04,
        );
        w.write();
        for k in 0..w.bodies.len() * 4 {
            checksum = checksum.wrapping_mul(1099511628211) ^ w.output[k].to_bits() as u64;
        }
    }
    println!("{} {} {}", w.emitted, w.drained, checksum);
}

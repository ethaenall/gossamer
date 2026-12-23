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
        let sample = &w.sample;
        assert!(sample.normal + sample.drag == sample.first);
        assert!(sample.first + sample.second == 0);
        assert!(sample.other <= HAIR);
        assert!(sample.point.dot(sample.point) < 100.0);
        assert!(remaining(w.emitted, w.drained, w.recycled) as usize == w.bodies.len() - START);
        w.write();
        for k in 0..w.bodies.len() * 4 {
            checksum = checksum.wrapping_mul(1099511628211) ^ w.output[k].to_bits() as u64;
        }
    }
    println!("{} {} {}", w.emitted, w.drained, checksum);
}

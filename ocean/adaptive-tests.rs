#[test]
fn every_face_contributes_once_for_all_tile_patterns() {
    // Four columns by two rows of tiles. The 256 masks put every 2x2
    // pattern at both walls and in the middle. Give even the unused
    // slots nonzero rates so a stray wall or internal transfer shows up.
    let n = 4 * TILE;
    let cells = n * (n / 2);
    let east: Vec<i32> = (0..cells).map(|i| 2 * i as i32 + 1).collect();
    let south: Vec<i32> = (0..cells).map(|i| -2 * (i as i32 + 1)).collect();
    for mask in 0_usize..256 {
        let mut sea = Tiles::new(n, 0.);
        for tile in 0..8 {
            sea.resize(tile, mask & (1 << tile) != 0);
        }
        sea.east.copy_from_slice(&east);
        sea.south.copy_from_slice(&south);

        // Independently sum the physical divergence into each represented
        // volume. The faces inside a 2x2 coarse block cancel in this sum.
        let mut delta = vec![0; cells];
        for y in 0..n / 2 {
            for x in 0..n {
                let i = y * n + x;
                let west = if x > 0 { east[i - 1] } else { 0 };
                let north = if y > 0 { south[i - n] } else { 0 };
                let right = if x + 1 < n { east[i] } else { 0 };
                let bottom = if y + 1 < n / 2 { south[i] } else { 0 };
                let tile = (y / TILE) * 4 + x / TILE;
                let slot = if mask & (1 << tile) != 0 {
                    i
                } else {
                    i - x % 2 - (y % 2) * n
                };
                delta[slot] += west + north - right - bottom;
            }
        }
        for phase in 1..=2 {
            // Zero gain and dt keep the prescribed velocities constant.
            sea.head.copy_from_slice(&sea.h);
            sea.integrate(0., 0., phase == 1, 2);
            for (i, &change) in delta.iter().enumerate() {
                assert_eq!(
                    sea.h[i],
                    phase * change,
                    "mask {mask:08b}, phase {phase}, slot {i}"
                );
            }
        }
    }
}

#[test]
fn mixed_faces_exchange_both_lanes() {
    let n = 4 * TILE;
    for (dir, along) in [(1, n), (n, 1)] {
        for fine_first in [false, true] {
            let edge = (TILE - 1) * dir;
            let fine = if fine_first { edge } else { edge + dir };
            let coarse = if fine_first { edge + dir } else { edge - dir };
            let mut h = vec![0; n * n / 2];
            let mut flux = vec![0; h.len()];
            h[coarse] = -9;
            h[fine] = -43;
            h[fine + along] = 28;
            flux[edge] = -2;
            flux[edge + along] = 3;
            let head = h.clone();
            seam(
                &head,
                &mut h,
                &mut flux,
                edge,
                dir,
                along,
                fine_first,
                3. / 16.,
                0.75,
            );

            // Mean -9/4 and effective gain 1/8 give +5 and -3 toward
            // the fine side. Inertia adds -1 and +2 toward east/south.
            let (amounts, rates) = if fine_first {
                ([6, -5], [-6, 5])
            } else {
                ([4, -1], [4, -1])
            };
            assert_eq!([flux[edge], flux[edge + along]], rates);
            assert_eq!([h[fine] + 43, h[fine + along] - 28], amounts);
            assert_eq!(h[coarse], -9 - amounts[0] - amounts[1]);
            assert_eq!(h.iter().sum::<i32>(), -9 - 43 + 28);
        }
    }
}

#[test]
fn changing_resolution_preserves_block_sums_and_outer_fluxes() {
    let n = 6 * TILE;
    let mut sea = Tiles::new(n, 0.);
    let tile = n / TILE + 1; // Interior tile with neighbors on all sides.
    sea.resize(tile, true);
    let mut blocks = Vec::new();
    for j in (TILE..2 * TILE).step_by(2) {
        for i in (TILE..2 * TILE).step_by(2) {
            let k = j * n + i;
            let total = (blocks.len() % 16) as i32 - 8;
            sea.h[k] = total - 12;
            sea.h[k + 1] = 7;
            sea.h[k + n] = 20;
            sea.h[k + n + 1] = -15;
            blocks.push((k, total));
        }
    }
    for i in 0..sea.h.len() {
        sea.east[i] = (i % 67) as i32 - 33;
        sea.south[i] = 25 - (i % 53) as i32;
    }
    let (east, south) = (sea.east.clone(), sea.south.clone());
    for fine in [false, true, false, true] {
        sea.resize(tile, fine);
        assert_eq!(sea.mask[tile].fine, fine);
        for &(k, total) in &blocks {
            if !fine {
                assert_eq!(sea.h[k], total);
            }
            for i in [k, k + n] {
                assert_eq!(
                    [sea.east[i - 1], sea.east[i + 1]],
                    [east[i - 1], east[i + 1]]
                );
            }
            for i in [k, k + 1] {
                assert_eq!(
                    [sea.south[i - n], sea.south[i + n]],
                    [south[i - n], south[i + n]]
                );
            }
        }
        let frame = sea.frame();
        for &(k, total) in &blocks {
            let cells = [frame[k], frame[k + 1], frame[k + n], frame[k + n + 1]];
            assert_eq!(cells.iter().sum::<i32>(), total);
            assert_eq!(*cells.iter().min().unwrap(), total.div_euclid(4));
            assert_eq!(
                cells.iter().filter(|&&h| h > total.div_euclid(4)).count(),
                total.rem_euclid(4) as usize
            );
        }
    }
}

#[test]
fn crest_crosses_a_mixed_seam_and_returns() {
    // A 128-column strip with the 512-grid spacing and timestep. Repeat
    // the same pulse in every row. The right wall is 32 cells past the
    // seam. The left-wall reflection reaches these probes much later.
    const N: usize = 128;
    const EDGE: usize = 96;
    const SOURCE: usize = 64;
    const PROBES: [usize; 3] = [EDGE - 8, EDGE, EDGE + 8];
    let dt = 1. / 240.;
    let speed = 10. * dt / (48. / 512.);
    let mut pulse = [0; N];
    for (i, h) in pulse.iter_mut().enumerate() {
        let x = (i as f64 + 0.5 - SOURCE as f64) / 12.;
        *h = (1024. * (1. - x * x).max(0.).powi(3)).round() as i32;
    }
    // Scaling first makes the compensating background an exact integer.
    let background: i32 = pulse.iter().sum();
    for h in &mut pulse {
        *h = *h * N as i32 - background;
    }
    for fine_left in [false, true] {
        let mut sea = Tiles::new(N, 0.);
        for tile in 0..sea.mask.len() {
            sea.resize(tile, true);
        }
        for row in sea.h.chunks_exact_mut(N) {
            row.copy_from_slice(&pulse);
        }
        for tile in 0..sea.mask.len() {
            let left = sea.start(tile) % N < EDGE;
            sea.resize(tile, left == fine_left);
        }
        assert_eq!(sea.active(), N * if fine_left { EDGE } else { N - EDGE });
        let mut right = (N / 2) as i64 * pulse[EDGE..].iter().map(|&h| h as i64).sum::<i64>();
        let mut peaks = [[(i64::MIN, 0, 0_i64); 3]; 2];
        let mut passage = [0_i64; 2];
        for step in 1..=288 {
            // No crater pressure or regridding. Two fine steps share
            // one coarse momentum update, with fresh heads on each.
            sea.head.copy_from_slice(&sea.h);
            sea.integrate(speed * speed, dt, step % 2 == 1, 2);
            let flux: i64 = sea
                .east
                .chunks_exact(N)
                .map(|row| row[EDGE - 1] as i64)
                .sum();
            let (mut left, mut next) = (0_i64, 0_i64);
            let mut samples = [0_i64; 3];
            for row in sea.frame().chunks_exact(N) {
                left += row[..EDGE].iter().map(|&h| h as i64).sum::<i64>();
                next += row[EDGE..].iter().map(|&h| h as i64).sum::<i64>();
                for (j, x) in PROBES.into_iter().enumerate() {
                    samples[j] += row[x - 1] as i64 + row[x] as i64;
                }
            }
            assert_eq!(left + next, 0, "volume at substep {step}");
            assert_eq!(next - right, flux, "eastward transfer at substep {step}");
            right = next;

            // Compare path lengths to the expected arrival of the pulse
            // center. Allow one pulse half-width for spreading.
            for leg in 0..2 {
                for (j, x) in PROBES.into_iter().enumerate() {
                    let path = if leg == 0 {
                        x - SOURCE
                    } else {
                        2 * N - SOURCE - x
                    };
                    if (step as f32 * speed - path as f32).abs() <= 12. {
                        if j == 1 {
                            passage[leg] += flux;
                        }
                        if samples[j] > peaks[leg][j].0 {
                            peaks[leg][j] = (samples[j], step, flux);
                        }
                    }
                }
            }
        }
        for leg in 0..2 {
            let [a, b, c] = peaks[leg];
            let sign = if leg == 0 { 1 } else { -1 };
            // Two columns in N/2 rows. Require a positive crest, the
            // correct order of arrivals, and both peak and net transport.
            assert!(a.0.min(b.0).min(c.0) > 6553 * N as i64, "peaks {peaks:?}");
            let (first, last) = if leg == 0 { (a, c) } else { (c, a) };
            assert!(first.1 < b.1 && b.1 < last.1, "peaks {peaks:?}");
            assert!(
                sign * b.2 > 0 && sign * passage[leg] > 0,
                "peaks {peaks:?}, net {passage:?}"
            );
        }
    }
}

#[test]
fn tangential_ramp_has_no_normal_flow() {
    let n = 4 * TILE;
    for (dir, along) in [(1, n), (n, 1)] {
        for fine_first in [false, true] {
            let edge = (TILE - 1) * dir;
            let fine = if fine_first { edge } else { edge + dir };
            let coarse = if fine_first { edge + dir } else { edge - dir };
            let mut h = vec![0; n * n / 2];
            for lane in 0..TILE {
                let height = 68 * lane as i32 - 1024;
                h[fine + lane * along] = height;
                h[coarse + (lane / 2) * 2 * along] += 2 * height;
            }
            let head = h.clone();
            let mut flux = vec![0; h.len()];
            seam(
                &head, &mut h, &mut flux, edge, dir, along, fine_first, 0.19, 0.99,
            );
            assert!(flux.iter().all(|&v| v == 0));
            assert!(h == head);
        }
    }
}

#[test]
fn pair_updates_momentum_once_and_a_short_final_step_uses_half_gain() {
    let mut t = Tiles::new(64, 0.);
    t.h[0] = 256;
    t.head.copy_from_slice(&t.h);
    t.integrate(0.25, 0., true, 2);
    assert_eq!(t.east[1], 16);
    assert_eq!(t.h[0], 192);
    t.head.copy_from_slice(&t.h);
    t.integrate(0.25, 0., false, 2);
    assert_eq!(t.east[1], 16);
    assert_eq!(t.h[0], 128);
    t.head.copy_from_slice(&t.h);
    t.integrate(0.25, 0., true, 1);
    assert_eq!(t.east[1], 18);
    assert_eq!(t.h[0], 56);
}

#[test]
#[ignore = "full dense replays on the two scored grids"]
fn all_fine_half_matches_every_dense_frame() {
    for (n, x) in [(512, 0.), (1024, 8.)] {
        let mut reference = super::super::Sea::new(n, 4., x, 16.);
        let mut t = Tiles::new(n, x);
        for tick in 1..=432 {
            // Keep every tile fine by clearing the quiet counter.
            t.mask.fill(Tile {
                fine: true,
                quiet: 0,
            });
            reference.advance();
            t.advance();
            assert_eq!(t.active(), n * n);
            let north = t.frame();
            for (j, row) in reference.h.chunks_exact(n).enumerate() {
                let i = j.min(n - 1 - j) * n;
                assert!(row == &north[i..i + n], "n={n} tick={tick} row={j}");
            }
        }
    }
}

#[test]
fn a_crest_crosses_the_coarsest_tile_boundary_on_time() {
    // At -12 the probe is the first cell across the seam. At the
    // two other offsets the pressure footprint narrowly misses it.
    let n = 64;
    for x in [-12., -4.125, 4.125] {
        let mut dense = super::super::Sea::new(n, 4., x, 16.);
        let mut tiles = Tiles::new(n, x);
        let column = ((36. + x) * n as f32 / 48.) as usize;
        let probe = n * n / 2 + column;
        let mut arrivals = [0_usize; 2];
        let mut partial = false;
        for tick in 1..=432 {
            dense.advance();
            tiles.advance();
            let count = tiles.active();
            partial |= count > 0 && count < n * n;
            let half = tiles.frame();
            assert_eq!(half.iter().map(|&h| h as i64).sum::<i64>(), 0);
            for (i, h) in [dense.h[probe], half[probe - n]].into_iter().enumerate() {
                if h > 6553 && arrivals[i] == 0 {
                    arrivals[i] = tick;
                }
            }
            if [144, 180, 240, 336, 432].contains(&tick) {
                for (v, h) in half.iter().zip(&dense.h) {
                    assert!(v.abs_diff(*h) <= 6553, "x={x} tick={tick}");
                }
            }
        }
        assert!(partial && arrivals[0] > 0 && arrivals[1] > 0);
        assert!(arrivals[0].abs_diff(arrivals[1]) <= 1, "x={x} {arrivals:?}");
    }
}

#[test]
fn lane_rate_stays_in_the_checked_domain() {
    for k in [-8_388_607, 8_388_607] {
        assert_eq!(rate(k, 0), k);
        assert_eq!(rate(k, -k), 0);
        let over = k + k.signum();
        for (a, b) in [(over, -k), (-k, over), (k, k.signum())] {
            assert!(std::panic::catch_unwind(|| rate(a, b)).is_err());
        }
    }
}

#[test]
fn regrid_follows_velocity_and_preserves_a_trough_after_quiet_ticks() {
    let mut t = Tiles::new(128, 0.);
    let tile = 1;
    let k = t.start(tile);
    let scan = |s: &mut Tiles| s.regrid(1, 1. / 120., 48. / 128.);
    // The incoming west face belongs to the previous tile.
    t.east[k - 1] = -REFINE - 1;
    scan(&mut t);
    assert!(t.mask[tile].fine);
    t.east.fill(0);
    t.h[k] = QUIET + 1;
    t.h[k + 1] = -QUIET - 1;
    for _ in 0..4 {
        scan(&mut t);
    }
    assert!(t.mask[tile].fine);
    t.h[k] = -1;
    t.h[k + 1] = 0;
    for _ in 0..3 {
        scan(&mut t);
        assert!(t.mask[tile].fine);
    }
    scan(&mut t);
    assert!(!t.mask[tile].fine);
    assert_eq!(t.h[k], -1);
    let last = k + t.n + 1;
    assert_eq!(t.frame()[last], -1);
}

#[test]
fn advance_finishes_odd_ticks_on_the_short_coarse_clock() {
    // Four identical outgoing lanes. At 256 the lone step adds 101
    // to 796. At 768 the pair uses 202 + 797 twice, leaving totals
    // -3896 and 3996. The last step adds -194 to 997.
    for (n, rate, total) in [(256, 897, 508), (768, 803, -7108)] {
        let mut t = Tiles::new(n, 0.);
        t.h[0] = 4096;
        t.east[1] = 800;
        t.east[n + 1] = 800;
        t.south[n] = 800;
        t.south[n + 1] = 800;
        t.advance();
        assert_eq!(t.active(), 0);
        assert_eq!(t.clock, (n / 256) as u32);
        assert_eq!(t.h[0], total);
        assert_eq!(t.east[1], rate);
        assert_eq!(t.south[n + 1], rate);
    }
}

#[test]
fn scored_tiles_follow_the_crest_and_release_quiet_water() {
    for (n, x) in [(512, 0.), (1024, 8.)] {
        let mut t = Tiles::new(n, x);
        let mut previous = 0;
        let mut released = false;
        for tick in 1..=432 {
            t.advance();
            let active = t.active();
            let fine = |col: f32| {
                let i = ((col + 24.) * n as f32 / 48.) as usize;
                t.mask[(n / 2 / TILE - 1) * (n / TILE) + i / TILE].fine
            };
            if tick <= 112 {
                assert_eq!(active, 0);
            }
            if tick == 144 {
                assert!(fine(x) && !fine(23.));
                assert!(active > 0 && active < n * n / 4);
            }
            if n == 1024 && (tick == 226 || tick == 370) {
                // x=18 on the trip to the wall and back.
                assert!(fine(18.), "tick {tick}");
            }
            if (n == 512 && tick == 432) || (n == 1024 && tick == 296) {
                assert!(fine(23.), "wall at tick {tick}");
            }
            released |= active < previous;
            previous = active;
        }
        assert!(released && previous > n * n / 4 && previous < n * n);
    }
}

#[test]
fn mixed_faces_refresh_heads_and_rates_on_the_second_step() {
    let n = 4 * TILE;
    for (dir, along, next) in [(1, n, 1), (n, 1, n / TILE)] {
        for fine_first in [false, true] {
            let mut sea = Tiles::new(n, 0.);
            sea.resize(if fine_first { 0 } else { next }, true);
            let edge = (TILE - 1) * dir + 8 * along;
            let fine = if fine_first { edge } else { edge + dir };
            let coarse = if fine_first { edge + dir } else { edge - dir };
            let sign = if fine_first { -1 } else { 1 };
            sea.h[fine] = -160;
            sea.h[fine + along] = 80;
            let flux = if dir == 1 { &mut sea.east } else { &mut sea.south };
            flux[edge] = sign * 8;
            flux[edge + along] = -sign * 4;

            // The coarse block is a local extremum after the first step,
            // so neither step includes a tangential slope. With gain 3/16
            // and retention 3/4 the first receipts are 20+6 and -10-3.
            // Other fine faces contribute 30+30+45 and -15-15-45.
            // On the second step the coarse mean is -13/4. The two
            // receipts become trunc(25.75/8)+19 and trunc(4.75/8)-9.
            // The other faces now contribute 22+22+36 and -7-7-36.
            for (first, rates, heights) in [
                (true, [26, -13], [-29, -8, -13]),
                (false, [22, -9], [73, -67, -26]),
            ] {
                let dt = 25. / 48.;
                sea.freeze(dt, 48. / n as f32);
                sea.integrate(3. / 16., dt, first, 2);
                let flux = if dir == 1 { &sea.east } else { &sea.south };
                assert_eq!([sign * flux[edge], sign * flux[edge + along]], rates);
                assert_eq!([sea.h[fine], sea.h[fine + along], sea.h[coarse]], heights);
                assert_eq!(sea.h.iter().sum::<i32>(), -80);
            }
        }
    }
}

#[test]
fn quiet_tiles_keep_momentum_and_check_large_rates() {
    let mut h = [0; 8];
    let flat = h;
    let mut flow = [0; 8];
    flow[0] = -12;
    fine_face(&flat, &mut h, &mut flow, 0, 1, 0.25, 0.5);
    assert_eq!(&h[..2], &[6, -6]);

    // A single active lane must prevent a coarse skip in either phase.
    for lane in [1, 5] {
        for first in [true, false] {
            h.fill(0);
            flow.fill(0);
            flow[lane] = 12;
            coarse_face(&flat, &mut h, &mut flow, 0, 1, 4, 0.25, 0.5, first);
            let q = if first { 6 } else { 12 };
            assert_eq!((h[0], h[2]), (-q, q));
        }
    }
    for value in [-f32::MAX, f32::MAX, -8388608., 8388608.] {
        assert!(std::panic::catch_unwind(|| rate(quantize(value), 0)).is_err());
    }
}

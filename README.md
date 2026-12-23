# Gossamer

Gossamer is an experiment in simulating water, cloth, and hair together in real time with [OpenRattle](https://github.com/openrattleorg/rattle).

**Design stage** · [First stress test](#milestone-1-catch-the-spill) · [Apache 2.0](LICENSE)

## Vision

If you bake the cloth first, water can follow every wrinkle in it. It can’t make a new one.

I want to grab a corner of the cloth just as the water starts to spill and see if I can catch it. If the fabric feels too stiff, I want to change the tension and try again without waiting for another bake.

Lay a lock of hair across a fold and the current pulls the strands along. Those same strands can split the stream, changing where the water collects and how the cloth sags.

The goal is one solver where all three materials exchange momentum in the same time step. The first rule I’d check with OpenRattle is that the water and the strand receive equal and opposite impulses at each contact.

## Milestone 1. Catch the spill

There’s no runnable demo yet. Here’s the plan for the first interactive stress test.

1. Pour water onto a loose sheet of fabric with a lock of hair resting on it.
2. Lift the low corner before the water spills over the edge.
3. Pull the hair out of the stream and watch where the water goes.

All three materials have to respond to each other in real time, with no pre-baked motion. The benchmark should show frame times during the pour, the hardware used, and the number of particles, cloth vertices, and hair strands.

Have a simpler way to test the same interaction? [Describe the scene in an issue](https://github.com/ethaenall/gossamer/issues/new).

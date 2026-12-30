// Reproduce the same slip geometry in the rescue and shared-load fixtures.
// These are starting states of the ordinary ice random stream.
export const iceSeeds = {
  first: 1972, // first roll < 0.01
  third: 12, // .241, .367, .036
  protected: 18, // .243, .911, .144, .334, .380, .081
  careful: 46, // .254, .451, .316, .371, .042, .017
  safe: 0, // at least eight consecutive safe strides
}

# Sample measurements

**Study project, not for medical use.**

A sample is a dataset record with a class and measurements from a digitized fine needle aspirate image. I use the Wisconsin Diagnostic Breast Cancer dataset distributed with scikit-learn 1.7.2. The UCI catalogue credits William Wolberg, Olvi Mangasarian, Nick Street and W. Street, and lists the dataset under CC BY 4.0. The measurements describe cell nuclei in digitized images of fine needle aspirates. This is the diagnostic dataset. [UCI catalogue and citation](https://doi.org/10.24432/C5DW2B) · [Licence](https://creativecommons.org/licenses/by/4.0/)

The catalogue reference date for this project is 2026-12-29. In samples.csv the id is the zero-based row number in the scikit-learn copy. I added this number for joining files and recoded the target as 1 for malignant and 0 for benign. The SHA-256 of the generated CSV is `6021ebb70d5b17e1f746f1775398d6ff3333a4e0b36e18e7c97ae0db0f1a14ae`. The export also writes [the data manifest](../results/data-manifest.json).

The earlier comparison file preserves the reported columns from the first experiment, including rounding. The repeated comparison is computed from the sample measurements.

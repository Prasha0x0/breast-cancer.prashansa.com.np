# Threshold protocol

Study project, not for medical use.

I use a stratified split with seed 42. I chose the RBF support vector machine for the threshold example because it was one of the three tied models in the earlier comparison. This is a retrospective study. I cannot verify the earlier test row identities.

I shuffle the training rows into five stratified folds with each seed from 42 through 61. Each training sample receives one probability per repeat from a fit that excluded it. I average these probabilities by sample before applying a threshold. A probability at or above the threshold counts as a malignant prediction. I use thresholds from 0 to 1 in steps of 0.01 and choose the highest one that reaches 98% recall on the training scores. I then fit this model on the full training split and report the four counts on the held-out split at that single threshold. I do not use the test scores to revise the rule.

The cost exercise uses training scores only. For a chosen weight, it minimizes the count recorded as benign and predicted malignant plus the weighted count recorded as malignant and predicted benign. In a tie it takes the highest threshold. The weight compares classification errors on dataset records.

For the film I run a separate five-fold split with seed 42 across the whole dataset. I use these predictions only to describe agreement. The probability for the moving plane comes from the RBF model in this descriptive split.

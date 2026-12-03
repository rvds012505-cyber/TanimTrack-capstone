# TanimTrack plant classifier

This service runs the CPU ONNX export of Rodayna Emad Mohamed's [PlantVillage DINOv2 model](https://huggingface.co/rodynaemad/plant-disease-dinov2-small), licensed under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). The Dockerfile pins the model and the accompanying label and centroid data by revision. The inference code uses ImageNet normalization and the publisher's centroid threshold, with an additional minimum class score. A rejected image returns a null label. Class scores are not calibrated probabilities of disease in backyard photos.

The model screens single-leaf photos for supported classes. Field photos, fruit, and unfamiliar crops need separate validation before release. Keep the production domain pointed at the existing service during staging.

For a separate Render Docker web service, use root directory `classifier`, Dockerfile `./Dockerfile`, and health check `/health`. Set a private random `CLASSIFIER_TOKEN` of at least 32 characters. On the staging PHP service, set the same token and `CLASSIFIER_URL` to the full HTTPS `/predict` endpoint. PHP keeps the current session, file checks, and database write path. Staging should use a dedicated database and test accounts.

"""Model families compared in the forecasting study, behind one small interface."""
from .sequence import GRU, TCN
from .tabular import Forest, Gbm, Linear, Prior

ALL = {"Always the base rate": Prior, "Logistic regression": Linear, "Random forest": Forest, "LightGBM": Gbm, "GRU": GRU, "Temporal convolution": TCN}
__all__ = ["ALL", "Forest", "GRU", "Gbm", "Linear", "Prior", "TCN"]

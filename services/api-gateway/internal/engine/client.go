package engine

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"
)

const maxEngineResponse = 2 << 20 // 2 MiB

type Client struct {
	baseURL string
	http    *http.Client
}

type Response struct {
	Status      int
	ContentType string
	Body        []byte
}

func New(baseURL string) *Client {
	return &Client{
		baseURL: strings.TrimRight(baseURL, "/"),
		http: &http.Client{
			Timeout: 6 * time.Second,
		},
	}
}

func (c *Client) Do(
	ctx context.Context,
	method string,
	path string,
	userID string,
	body []byte,
) (Response, error) {
	target, err := url.Parse(c.baseURL + path)
	if err != nil {
		return Response{}, fmt.Errorf("build engine url: %w", err)
	}

	var reader io.Reader
	if len(body) > 0 {
		reader = bytes.NewReader(body)
	}

	request, err := http.NewRequestWithContext(ctx, method, target.String(), reader)
	if err != nil {
		return Response{}, fmt.Errorf("create engine request: %w", err)
	}
	request.Header.Set("Accept", "application/json")
	if len(body) > 0 {
		request.Header.Set("Content-Type", "application/json")
	}
	if userID != "" {
		request.Header.Set("X-User-Id", userID)
	}

	response, err := c.http.Do(request)
	if err != nil {
		return Response{}, fmt.Errorf("call engine: %w", err)
	}
	defer response.Body.Close()

	payload, err := io.ReadAll(io.LimitReader(response.Body, maxEngineResponse))
	if err != nil {
		return Response{}, fmt.Errorf("read engine response: %w", err)
	}

	return Response{
		Status:      response.StatusCode,
		ContentType: response.Header.Get("Content-Type"),
		Body:        payload,
	}, nil
}

func (c *Client) RawGet(ctx context.Context, path string) (json.RawMessage, error) {
	response, err := c.Do(ctx, http.MethodGet, path, "", nil)
	if err != nil {
		return nil, err
	}
	if response.Status < 200 || response.Status >= 300 {
		return nil, fmt.Errorf("engine returned %d", response.Status)
	}
	if !json.Valid(response.Body) {
		return nil, fmt.Errorf("engine returned invalid json")
	}
	return json.RawMessage(response.Body), nil
}

func (c *Client) Health(ctx context.Context) error {
	response, err := c.Do(ctx, http.MethodGet, "/health", "", nil)
	if err != nil {
		return err
	}
	if response.Status != http.StatusOK {
		return fmt.Errorf("engine health status %d", response.Status)
	}
	return nil
}
